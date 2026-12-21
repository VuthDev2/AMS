-- Graduation Management: eligibility verification, multi-office clearance checklist, graduate records, and certificate tracking.

create table if not exists public.graduation_records (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null unique references public.students(id) on delete cascade,
  target_term text,
  required_credits numeric(6, 2) not null default 120 check (required_credits > 0),
  earned_credits numeric(6, 2) not null default 0 check (earned_credits >= 0),
  cgpa numeric(4, 2) not null default 0 check (cgpa between 0 and 4),
  academic_cleared boolean not null default false,
  finance_cleared boolean not null default false,
  library_cleared boolean not null default false,
  registrar_cleared boolean not null default false,
  status text not null default 'IN_CLEARANCE' check (status in ('IN_CLEARANCE', 'APPROVED', 'CONFERRED', 'HOLD')),
  honors text not null default 'NONE' check (honors in ('NONE', 'CUM_LAUDE', 'MAGNA_CUM_LAUDE', 'SUMMA_CUM_LAUDE')),
  certificate_code text unique,
  conferred_on date,
  remarks text,
  reviewed_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists graduation_records_status_idx
  on public.graduation_records (status, conferred_on desc);

alter table public.graduation_records enable row level security;

grant select, insert, update, delete on public.graduation_records to authenticated;

drop policy if exists graduation_records_select_permitted on public.graduation_records;
create policy graduation_records_select_permitted on public.graduation_records
  for select to authenticated
  using (
    public.current_app_role() in ('ADMIN', 'STAFF', 'HOD')
    or student_id in (select id from public.students where user_id = auth.uid())
  );

drop policy if exists graduation_records_manage_staff on public.graduation_records;
create policy graduation_records_manage_staff on public.graduation_records
  for all to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'))
  with check (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

drop trigger if exists audit_graduation_records on public.graduation_records;
create trigger audit_graduation_records
  after insert or update or delete on public.graduation_records
  for each row execute function public.log_audit_change();

insert into public.role_permissions (role, permission) values
  ('STUDENT', 'graduation:view'),
  ('STAFF', 'graduation:view'),
  ('HOD', 'graduation:view'),
  ('ADMIN', 'graduation:view')
on conflict (role, permission) do nothing;
