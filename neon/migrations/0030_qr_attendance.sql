-- QR-Code Attendance Check-in: time-limited session codes and secure student check-in RPC.

create table if not exists public.attendance_qr_sessions (
  id uuid primary key default gen_random_uuid(),
  class_schedule_id uuid not null references public.class_schedule(id) on delete cascade,
  code text not null unique check (length(btrim(code)) between 4 and 16),
  expires_at timestamptz not null,
  created_by uuid references public.lecturers(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists attendance_qr_sessions_schedule_idx
  on public.attendance_qr_sessions (class_schedule_id, expires_at desc);

alter table public.attendance_qr_sessions enable row level security;

grant select, insert, update, delete on public.attendance_qr_sessions to authenticated;

drop policy if exists attendance_qr_sessions_select on public.attendance_qr_sessions;
create policy attendance_qr_sessions_select on public.attendance_qr_sessions
  for select to authenticated
  using (
    public.current_app_role() in ('ADMIN', 'STAFF', 'HOD', 'LECTURER')
  );

drop policy if exists attendance_qr_sessions_manage_lecturer on public.attendance_qr_sessions;
create policy attendance_qr_sessions_manage_lecturer on public.attendance_qr_sessions
  for all to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD', 'LECTURER'))
  with check (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD', 'LECTURER'));

create or replace function public.check_in_with_qr(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student_id uuid;
  v_schedule_id uuid;
  v_class_id uuid;
  v_course_code text;
begin
  select id into v_student_id
  from public.students
  where user_id = auth.uid();

  if v_student_id is null then
    raise exception 'Only enrolled students can check in with a QR code.';
  end if;

  select q.class_schedule_id, cs.class_id, c.course_code
  into v_schedule_id, v_class_id, v_course_code
  from public.attendance_qr_sessions q
  join public.class_schedule cs on cs.id = q.class_schedule_id
  join public.classes c on c.id = cs.class_id
  where q.code = upper(btrim(p_code))
    and q.expires_at > now()
  order by q.created_at desc
  limit 1;

  if v_schedule_id is null then
    raise exception 'Invalid or expired attendance QR code.';
  end if;

  if not exists (
    select 1 from public.class_enrollments
    where student_id = v_student_id
      and class_id = v_class_id
      and status = 'ENROLLED'
  ) then
    raise exception 'You are not actively enrolled in this class.';
  end if;

  insert into public.attendance (student_id, class_schedule_id, status, marked_at)
  values (v_student_id, v_schedule_id, 'PRESENT', now())
  on conflict (student_id, class_schedule_id)
  do update set status = 'PRESENT', marked_at = now();

  return jsonb_build_object(
    'ok', true,
    'schedule_id', v_schedule_id,
    'course_code', v_course_code
  );
end;
$$;

grant execute on function public.check_in_with_qr(text) to authenticated;
