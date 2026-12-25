// Centralized role-based access control (RBAC) for the KïTH dashboard.
// The permission matrix mirrors `public.role_permissions` in the database
// (migration 0012). Accounts hold one or more rows in `public.user_roles`; the
// UI reads the highest-privilege active role from `users.role` for now, while
// the database can authorize scoped roles via `has_permission()`.

export type AppRole = 'STUDENT' | 'LECTURER' | 'STAFF' | 'ADMISSION_STAFF' | 'HOD' | 'ADMIN'

export const APP_ROLES: AppRole[] = ['STUDENT', 'LECTURER', 'STAFF', 'ADMISSION_STAFF', 'HOD', 'ADMIN']

// A permission is a coarse-grained capability. Routes map to one or more.
export type Permission =
  | 'dashboard:view'
  | 'profile:view'
  | 'notifications:view'
  | 'requests:view'
  | 'announcements:view'
  | 'grade-appeals:view'
  | 'courses:view'
  | 'timetable:view'
  | 'exams:view'
  | 'graduation:view'
  | 'attendance:view'
  | 'grades:view'
  | 'internship-results:view'
  | 'degree-progress:view'
  | 'registration:view'
  | 'fees:view'
  | 'leaves:view'
  | 'mark-attendance:view'
  | 'leave-reviews:view'
  | 'admissions:view'
  | 'students:view'
  | 'transcripts:view'
  | 'documents:view'
  | 'workflow:view'
  | 'academic-setup:view'
  | 'analytics:view'
  | 'at-risk:view'
  | 'reports:view'
  | 'users:manage'
  | 'settings:manage'
  | 'audit-log:view'
  | 'integrations:view'

// Role -> set of permissions.
export const ROLE_PERMISSIONS: Record<AppRole, Permission[]> = {
  STUDENT: [
    'dashboard:view',
    'profile:view',
    'notifications:view',
    'requests:view',
    'announcements:view',
    'grade-appeals:view',
    'courses:view',
    'timetable:view',
    'exams:view',
    'graduation:view',
    'attendance:view',
    'grades:view',
    'degree-progress:view',
    'registration:view',
    'fees:view',
    'leaves:view',
  ],
  LECTURER: [
    'dashboard:view',
    'profile:view',
    'notifications:view',
    'requests:view',
    'announcements:view',
    'grade-appeals:view',
    'courses:view',
    'timetable:view',
    'exams:view',
    'graduation:view',
    'attendance:view',
    'grades:view',
    'mark-attendance:view',
    'leave-reviews:view',
  ],
  STAFF: [
    'dashboard:view',
    'profile:view',
    'notifications:view',
    'requests:view',
    'announcements:view',
    'grade-appeals:view',
    'courses:view',
    'timetable:view',
    'exams:view',
    'graduation:view',
    'fees:view',
    'leaves:view',
    'internship-results:view',
    'admissions:view',
    'students:view',
    'transcripts:view',
    'documents:view',
    'workflow:view',
    'integrations:view',
  ],
  ADMISSION_STAFF: [
    'dashboard:view',
    'profile:view',
    'notifications:view',
    'requests:view',
    'announcements:view',
    'admissions:view',
    'students:view',
    'transcripts:view',
    'courses:view',
  ],
  HOD: [
    'dashboard:view',
    'profile:view',
    'notifications:view',
    'requests:view',
    'announcements:view',
    'grade-appeals:view',
    'courses:view',
    'timetable:view',
    'exams:view',
    'graduation:view',
    'leaves:view',
    'fees:view',
    'internship-results:view',
    'analytics:view',
    'at-risk:view',
    'reports:view',
    'integrations:view',
    'admissions:view',
    'students:view',
  ],
  ADMIN: [
    'dashboard:view',
    'profile:view',
    'notifications:view',
    'requests:view',
    'announcements:view',
    'grade-appeals:view',
    'courses:view',
    'timetable:view',
    'exams:view',
    'graduation:view',
    'fees:view',
    'leaves:view',
    'internship-results:view',
    'admissions:view',
    'students:view',
    'transcripts:view',
    'documents:view',
    'workflow:view',
    'integrations:view',
    'analytics:view',
    'at-risk:view',
    'reports:view',
    'integrations:view',
    'users:manage',
    'settings:manage',
    'audit-log:view',
    'academic-setup:view',
  ],
}

// Route prefix -> required permission (first match wins).
const ROUTE_PERMISSIONS: { prefix: string; permission: Permission }[] = [
  { prefix: '/dashboard/profile', permission: 'profile:view' },
  { prefix: '/dashboard/notifications', permission: 'notifications:view' },
  { prefix: '/dashboard/requests', permission: 'requests:view' },
  { prefix: '/dashboard/announcements', permission: 'announcements:view' },
  { prefix: '/dashboard/grade-appeals', permission: 'grade-appeals:view' },
  { prefix: '/dashboard/courses', permission: 'courses:view' },
  { prefix: '/dashboard/timetable', permission: 'timetable:view' },
  { prefix: '/dashboard/exams', permission: 'exams:view' },
  { prefix: '/dashboard/graduation', permission: 'graduation:view' },
  { prefix: '/dashboard/attendance', permission: 'attendance:view' },
  { prefix: '/dashboard/grades', permission: 'grades:view' },
  { prefix: '/dashboard/internship-results', permission: 'internship-results:view' },
  { prefix: '/dashboard/degree-progress', permission: 'degree-progress:view' },
  { prefix: '/dashboard/registration', permission: 'registration:view' },
  { prefix: '/dashboard/fees', permission: 'fees:view' },
  { prefix: '/dashboard/leaves', permission: 'leaves:view' },
  { prefix: '/dashboard/mark-attendance', permission: 'mark-attendance:view' },
  { prefix: '/dashboard/leave-reviews', permission: 'leave-reviews:view' },
  { prefix: '/dashboard/admissions', permission: 'admissions:view' },
  { prefix: '/dashboard/students', permission: 'students:view' },
  { prefix: '/dashboard/transcripts', permission: 'transcripts:view' },
  { prefix: '/dashboard/documents', permission: 'documents:view' },
  { prefix: '/dashboard/workflow', permission: 'workflow:view' },
  { prefix: '/dashboard/registrar', permission: 'academic-setup:view' },
  { prefix: '/dashboard/academic-setup', permission: 'academic-setup:view' },
  { prefix: '/dashboard/analytics', permission: 'analytics:view' },
  { prefix: '/dashboard/at-risk', permission: 'at-risk:view' },
  { prefix: '/dashboard/reports', permission: 'reports:view' },
  { prefix: '/dashboard/users', permission: 'users:manage' },
  { prefix: '/dashboard/settings', permission: 'settings:manage' },
  { prefix: '/dashboard/audit-log', permission: 'audit-log:view' },
  { prefix: '/dashboard/integrations', permission: 'integrations:view' },
]

export function hasPermission(role: string | null | undefined, permission: Permission): boolean {
  if (!role) return false
  const perms = ROLE_PERMISSIONS[role as AppRole]
  if (!perms) return false
  return perms.includes(permission)
}

export function canAccessPath(role: string | null | undefined, pathname: string): boolean {
  // Dashboard root and unknown paths are allowed for any authenticated user.
  if (pathname === '/dashboard' || pathname === '/dashboard/') return true
  const match = ROUTE_PERMISSIONS.find((r) => pathname === r.prefix || pathname.startsWith(r.prefix + '/'))
  if (!match) return true
  return hasPermission(role, match.permission)
}

export function isAppRole(value: string | null | undefined): value is AppRole {
  return !!value && APP_ROLES.includes(value as AppRole)
}
