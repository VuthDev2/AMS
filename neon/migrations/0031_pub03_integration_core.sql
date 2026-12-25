-- PUB03 (RC01) Phase A: Integration core schema, stable external IDs, revisions,
-- HRMS read-only projections, service principals, snapshot paging, INT07 immutable receipts,
-- and configurable POL-AMS-01..18 demonstration policies.

-- 1. Extend existing core tables with stable external IDs, revisions, and PUB03 states.
alter table public.students
  add column if not exists external_id text unique,
  add column if not exists revision integer not null default 1 check (revision >= 1),
  add column if not exists status_effective_date date not null default current_date,
  add column if not exists updated_at timestamptz not null default now();

update public.students
set external_id = 'stu_' || substr(replace(id::text, '-', ''), 1, 12)
where external_id is null;

alter table public.class_enrollments
  add column if not exists external_id text unique,
  add column if not exists revision integer not null default 1 check (revision >= 1),
  add column if not exists updated_at timestamptz not null default now();

update public.class_enrollments
set external_id = 'enr_' || substr(replace(id::text, '-', ''), 1, 12)
where external_id is null;

alter table public.class_enrollments drop constraint if exists class_enrollments_status_check;
alter table public.class_enrollments
  add constraint class_enrollments_status_check
  check (status in ('ENROLLED', 'DROPPED', 'WITHDRAWN', 'COMPLETED'));

alter table public.classes
  add column if not exists external_id text unique,
  add column if not exists offering_status text not null default 'ACTIVE',
  add column if not exists revision integer not null default 1 check (revision >= 1),
  add column if not exists updated_at timestamptz not null default now();

update public.classes
set external_id = 'off_' || substr(replace(id::text, '-', ''), 1, 12)
where external_id is null;

alter table public.classes drop constraint if exists classes_offering_status_check;
alter table public.classes
  add constraint classes_offering_status_check
  check (offering_status in ('PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED'));

alter table public.class_schedule
  add column if not exists external_id text unique,
  add column if not exists room_id text,
  add column if not exists session_status text not null default 'SCHEDULED',
  add column if not exists revision integer not null default 1 check (revision >= 1),
  add column if not exists updated_at timestamptz not null default now();

update public.class_schedule
set external_id = 'ses_' || substr(replace(id::text, '-', ''), 1, 12)
where external_id is null;

alter table public.class_schedule drop constraint if exists class_schedule_session_status_check;
alter table public.class_schedule
  add constraint class_schedule_session_status_check
  check (session_status in ('SCHEDULED', 'COMPLETED', 'CANCELLED'));

alter table public.lecturers
  add column if not exists hrms_employee_id text unique;

-- POL-AMS-05: Support EXCUSED status (excluded from attendance denominator).
alter table public.attendance drop constraint if exists attendance_status_check;
alter table public.attendance
  add constraint attendance_status_check
  check (status in ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED'));

-- 2. Official assessment components (AMS05 / IR-AMS-06).
create table if not exists public.assessment_components (
  id uuid primary key default gen_random_uuid(),
  external_id text not null unique,
  class_id uuid not null references public.classes(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 160),
  maximum_score numeric(8, 2) not null check (maximum_score > 0),
  is_active boolean not null default true,
  revision integer not null default 1 check (revision >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists assessment_components_class_idx
  on public.assessment_components (class_id, is_active);

-- 3. Teaching assignments referencing HRMS employee IDs (AMS07 / IR-AMS-05).
create table if not exists public.teaching_assignments (
  id uuid primary key default gen_random_uuid(),
  external_id text not null unique,
  class_id uuid not null references public.classes(id) on delete cascade,
  hrms_employee_id text not null,
  teaching_role text not null default 'INSTRUCTOR' check (teaching_role in ('INSTRUCTOR', 'CO_INSTRUCTOR')),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'ENDED')),
  review_flagged boolean not null default false,
  revision integer not null default 1 check (revision >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (class_id, hrms_employee_id)
);

create index if not exists teaching_assignments_employee_idx
  on public.teaching_assignments (hrms_employee_id, status);

-- 4. Service principals (hashed bearer tokens; never exposed to browser).
create table if not exists public.service_principals (
  id uuid primary key default gen_random_uuid(),
  principal_name text not null unique,
  consumer_category text not null check (consumer_category in ('LMS', 'HRMS')),
  token_hash text not null unique,
  audience text not null default 'kit-capstone-ams-api',
  scopes text[] not null default '{}',
  is_revoked boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- 5. Snapshot paging store (IR-AMS-02: 10-min TTL, recognition until 70 min).
create table if not exists public.api_snapshots (
  snapshot_id text primary key,
  caller_principal_id uuid not null references public.service_principals(id) on delete cascade,
  operation_id text not null,
  page_size integer not null check (page_size between 1 and 100),
  snapshot_at timestamptz not null default now(),
  expires_at timestamptz not null,
  recognition_until timestamptz not null,
  items jsonb not null default '[]'::jsonb
);

create index if not exists api_snapshots_lookup_idx
  on public.api_snapshots (caller_principal_id, operation_id, expires_at);

-- 6. INT07 Immutable score import receipts & attempt log (IR-AMS-08..13).
create table if not exists public.assessment_import_receipts (
  import_id text primary key,
  export_id text not null unique,
  approval_id text not null,
  learning_score_id text not null,
  caller_principal_id uuid not null references public.service_principals(id),
  student_external_id text not null,
  offering_external_id text not null,
  component_external_id text not null,
  submitted_maximum numeric(8, 2) not null,
  score numeric(8, 2) not null,
  score_revision integer not null check (score_revision >= 1),
  approved_by_employee_id text not null,
  approved_at timestamptz not null,
  import_status text not null default 'RECEIVED_VALIDATED' check (import_status = 'RECEIVED_VALIDATED'),
  payload_canonical text not null,
  received_at timestamptz not null default now(),
  unique (student_external_id, offering_external_id, component_external_id, score_revision)
);

create index if not exists assessment_import_receipts_tuple_idx
  on public.assessment_import_receipts (student_external_id, offering_external_id, component_external_id, score_revision desc);

create or replace function public.prevent_receipt_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'assessment_import_receipts are immutable and cannot be modified or deleted.';
end;
$$;

drop trigger if exists immutable_assessment_import_receipts on public.assessment_import_receipts;
create trigger immutable_assessment_import_receipts
  before update or delete on public.assessment_import_receipts
  for each row execute function public.prevent_receipt_mutation();

create table if not exists public.assessment_import_attempts (
  id uuid primary key default gen_random_uuid(),
  correlation_id text not null,
  export_id text,
  caller_principal_id uuid,
  http_status integer not null,
  error_code text,
  outcome text not null check (outcome in ('ACCEPTED', 'REPLAYED', 'REJECTED')),
  created_at timestamptz not null default now()
);

create index if not exists assessment_import_attempts_created_idx
  on public.assessment_import_attempts (created_at desc);

-- 7. HRMS read-only projections & sync state (IR-AMS-14..19).
create table if not exists public.hrms_units (
  org_unit_id text primary key,
  name text not null,
  parent_unit_id text,
  status text not null default 'ACTIVE',
  revision integer not null default 1 check (revision >= 1),
  reference_available boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.hrms_employees (
  employee_id text primary key,
  full_name text not null,
  email text,
  unit_id text,
  position_title text,
  employment_status text not null default 'ACTIVE',
  revision integer not null default 1 check (revision >= 1),
  reference_available boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.hrms_employee_statuses (
  employee_id text primary key,
  status text not null check (status in ('ACTIVE', 'INACTIVE', 'SEPARATED')),
  effective_date date,
  revision integer not null default 1 check (revision >= 1),
  reference_available boolean not null default true,
  verified_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hrms_availability (
  availability_id text primary key,
  employee_id text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null check (status in ('UNAVAILABLE', 'CANCELLED')),
  revision integer not null default 1 check (revision >= 1),
  reference_available boolean not null default true,
  updated_at timestamptz not null default now(),
  check (end_at > start_at)
);

create table if not exists public.hrms_sync_state (
  operation_name text primary key,
  status text not null default 'STALE' check (status in ('FRESH', 'STALE', 'REFRESHING', 'FAILED')),
  last_snapshot_id text,
  last_success_at timestamptz,
  last_attempt_at timestamptz,
  last_error text,
  record_count integer not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.hrms_sync_state (operation_name, status) values
  ('listOrgUnits', 'STALE'),
  ('listEmployeeDirectory', 'STALE'),
  ('listEmployeeStatuses', 'STALE'),
  ('listAvailability', 'STALE')
on conflict (operation_name) do nothing;

-- 8. Configurable demonstration policies (XR-AMS-06: POL-AMS-01..18).
create table if not exists public.ams_policies (
  policy_id text primary key,
  label text not null,
  value_text text not null,
  is_demo_policy boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.ams_policies (policy_id, label, value_text) values
  ('POL-AMS-05', 'Attendance statuses', 'PRESENT,LATE,ABSENT,EXCUSED'),
  ('POL-AMS-06', 'Attendance formula denominator', 'PRESENT+LATE+ABSENT (EXCUSED excluded)'),
  ('POL-AMS-08', 'High-absence flag threshold', '20.00'),
  ('POL-AMS-08-MIN', 'Minimum counted sessions for flag', '5'),
  ('POL-AMS-09', 'HRMS reference freshness (minutes)', '15'),
  ('POL-AMS-11', 'Export row limit', '5000'),
  ('POL-AMS-13', 'Student CSV import row limit', '500'),
  ('POL-AMS-14', 'Component max change after receipt', 'DISALLOWED'),
  ('POL-AMS-15', 'Session duration bounds (minutes)', '30-240'),
  ('POL-AMS-16', 'Campus time zone', 'Asia/Phnom_Penh'),
  ('POL-AMS-17', 'INT07 status refresh timeout (seconds)', '5'),
  ('POL-AMS-18', 'Session inactivity limit (minutes)', '30')
on conflict (policy_id) do nothing;

-- 9. RLS & Grants for authenticated users.
alter table public.assessment_components enable row level security;
alter table public.teaching_assignments enable row level security;
alter table public.service_principals enable row level security;
alter table public.api_snapshots enable row level security;
alter table public.assessment_import_receipts enable row level security;
alter table public.assessment_import_attempts enable row level security;
alter table public.hrms_units enable row level security;
alter table public.hrms_employees enable row level security;
alter table public.hrms_employee_statuses enable row level security;
alter table public.hrms_availability enable row level security;
alter table public.hrms_sync_state enable row level security;
alter table public.ams_policies enable row level security;

grant select, insert, update, delete on public.assessment_components to authenticated;
grant select, insert, update, delete on public.teaching_assignments to authenticated;
grant select on public.assessment_import_receipts to authenticated;
grant select on public.assessment_import_attempts to authenticated;
grant select on public.hrms_units, public.hrms_employees, public.hrms_employee_statuses, public.hrms_availability, public.hrms_sync_state to authenticated;
grant select, update on public.ams_policies to authenticated;

drop policy if exists assessment_components_select on public.assessment_components;
create policy assessment_components_select on public.assessment_components
  for select to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD', 'LECTURER', 'STUDENT'));

drop policy if exists assessment_components_manage on public.assessment_components;
create policy assessment_components_manage on public.assessment_components
  for all to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'))
  with check (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

drop policy if exists teaching_assignments_select on public.teaching_assignments;
create policy teaching_assignments_select on public.teaching_assignments
  for select to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD', 'LECTURER'));

drop policy if exists teaching_assignments_manage on public.teaching_assignments;
create policy teaching_assignments_manage on public.teaching_assignments
  for all to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'))
  with check (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

-- IR-AMS-13: Receipts are read-only for officers only (students never see receipts).
drop policy if exists assessment_import_receipts_select_officer on public.assessment_import_receipts;
create policy assessment_import_receipts_select_officer on public.assessment_import_receipts
  for select to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

drop policy if exists assessment_import_attempts_select_officer on public.assessment_import_attempts;
create policy assessment_import_attempts_select_officer on public.assessment_import_attempts
  for select to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

drop policy if exists hrms_units_select on public.hrms_units;
create policy hrms_units_select on public.hrms_units
  for select to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD', 'LECTURER'));

drop policy if exists hrms_employees_select on public.hrms_employees;
create policy hrms_employees_select on public.hrms_employees
  for select to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD', 'LECTURER'));

drop policy if exists hrms_employee_statuses_select on public.hrms_employee_statuses;
create policy hrms_employee_statuses_select on public.hrms_employee_statuses
  for select to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

drop policy if exists hrms_availability_select on public.hrms_availability;
create policy hrms_availability_select on public.hrms_availability
  for select to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

drop policy if exists hrms_sync_state_select on public.hrms_sync_state;
create policy hrms_sync_state_select on public.hrms_sync_state
  for select to authenticated
  using (public.current_app_role() in ('ADMIN', 'STAFF', 'HOD'));

drop policy if exists ams_policies_select on public.ams_policies;
create policy ams_policies_select on public.ams_policies
  for select to authenticated
  using (true);

drop policy if exists ams_policies_manage on public.ams_policies;
create policy ams_policies_manage on public.ams_policies
  for update to authenticated
  using (public.current_app_role() = 'ADMIN')
  with check (public.current_app_role() = 'ADMIN');

insert into public.role_permissions (role, permission) values
  ('STAFF', 'integrations:view'),
  ('HOD', 'integrations:view'),
  ('ADMIN', 'integrations:view')
on conflict (role, permission) do nothing;
