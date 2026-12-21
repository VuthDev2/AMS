-- Scholarships & Fee Waivers for student tuition management.

create table if not exists public.scholarships (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 140),
  discount_type text not null default 'PERCENT' check (discount_type in ('PERCENT', 'FIXED')),
  discount_value numeric(10, 2) not null check (discount_value > 0),
  term text,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'SUSPENDED')),
  awarded_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists scholarships_student_idx
  on public.scholarships (student_id, status);

alter table public.scholarships enable row level security;

grant select, insert, update, delete on public.scholarships to authenticated;

drop policy if exists scholarships_select_permitted on public.scholarships;
create policy scholarships_select_permitted on public.scholarships
  for select to authenticated
  using (
    public.current_app_role() in ('ADMIN', 'STAFF', 'HOD')
    or student_id in (select id from public.students where user_id = auth.uid())
  );

drop policy if exists scholarships_manage_staff on public.scholarships;
create policy scholarships_manage_staff on public.scholarships
  for all to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'))
  with check (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

drop trigger if exists audit_scholarships on public.scholarships;
create trigger audit_scholarships
  after insert or update or delete on public.scholarships
  for each row execute function public.log_audit_change();
