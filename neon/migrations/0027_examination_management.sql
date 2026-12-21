-- Examination Management: exam schedules, room allocation, student eligibility/registration, and exam attendance.

create table if not exists public.exam_sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  exam_type text not null default 'FINAL' check (exam_type in ('MIDTERM', 'FINAL', 'QUIZ', 'MAKEUP')),
  title text not null check (length(btrim(title)) between 1 and 140),
  exam_date date not null,
  time_start time not null,
  time_end time not null,
  room text not null check (length(btrim(room)) between 1 and 60),
  capacity integer not null default 40 check (capacity between 1 and 500),
  proctor_name text,
  instructions text,
  status text not null default 'SCHEDULED' check (status in ('SCHEDULED', 'COMPLETED', 'CANCELLED')),
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (time_end > time_start)
);

create index if not exists exam_sessions_date_room_idx
  on public.exam_sessions (exam_date, room, status);

create index if not exists exam_sessions_class_idx
  on public.exam_sessions (class_id, exam_date);

create table if not exists public.exam_registrations (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exam_sessions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  seat_number text,
  eligibility_status text not null default 'ELIGIBLE' check (eligibility_status in ('ELIGIBLE', 'HOLD', 'EXEMPT')),
  registration_status text not null default 'REGISTERED' check (registration_status in ('REGISTERED', 'CANCELLED')),
  attendance_status text not null default 'PENDING' check (attendance_status in ('PENDING', 'PRESENT', 'ABSENT', 'EXCUSED')),
  remarks text,
  marked_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (exam_id, student_id)
);

create index if not exists exam_registrations_exam_idx
  on public.exam_registrations (exam_id, seat_number);

create index if not exists exam_registrations_student_idx
  on public.exam_registrations (student_id);

alter table public.exam_sessions enable row level security;
alter table public.exam_registrations enable row level security;

grant select, insert, update, delete on public.exam_sessions to authenticated;
grant select, insert, update, delete on public.exam_registrations to authenticated;

drop policy if exists exam_sessions_select_permitted on public.exam_sessions;
create policy exam_sessions_select_permitted on public.exam_sessions
  for select to authenticated
  using (
    public.current_app_role() in ('ADMIN', 'STAFF', 'HOD', 'LECTURER')
    or (
      status <> 'CANCELLED'
      and class_id in (
        select e.class_id
        from public.class_enrollments e
        join public.students s on s.id = e.student_id
        where s.user_id = auth.uid()
          and e.status = 'ENROLLED'
      )
    )
    or id in (
      select er.exam_id
      from public.exam_registrations er
      join public.students s on s.id = er.student_id
      where s.user_id = auth.uid()
    )
  );

drop policy if exists exam_sessions_manage_staff on public.exam_sessions;
create policy exam_sessions_manage_staff on public.exam_sessions
  for all to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'))
  with check (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

drop policy if exists exam_registrations_select_permitted on public.exam_registrations;
create policy exam_registrations_select_permitted on public.exam_registrations
  for select to authenticated
  using (
    public.current_app_role() in ('ADMIN', 'STAFF', 'HOD', 'LECTURER')
    or student_id in (select id from public.students where user_id = auth.uid())
  );

drop policy if exists exam_registrations_manage_staff on public.exam_registrations;
create policy exam_registrations_manage_staff on public.exam_registrations
  for all to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'))
  with check (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

drop policy if exists exam_registrations_lecturer_attendance on public.exam_registrations;
create policy exam_registrations_lecturer_attendance on public.exam_registrations
  for update to authenticated
  using (
    public.current_app_role() = 'LECTURER'
    and exam_id in (
      select es.id
      from public.exam_sessions es
      join public.classes c on c.id = es.class_id
      join public.lecturers l on l.id = c.lecturer_id
      where l.user_id = auth.uid()
    )
  )
  with check (public.current_app_role() = 'LECTURER');

drop trigger if exists audit_exam_sessions on public.exam_sessions;
create trigger audit_exam_sessions
  after insert or update or delete on public.exam_sessions
  for each row execute function public.log_audit_change();

drop trigger if exists audit_exam_registrations on public.exam_registrations;
create trigger audit_exam_registrations
  after insert or update or delete on public.exam_registrations
  for each row execute function public.log_audit_change();

insert into public.role_permissions (role, permission) values
  ('STUDENT', 'exams:view'),
  ('LECTURER', 'exams:view'),
  ('STAFF', 'exams:view'),
  ('HOD', 'exams:view'),
  ('ADMIN', 'exams:view')
on conflict (role, permission) do nothing;
