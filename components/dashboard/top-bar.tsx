'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronRight, Home } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { AppPreferenceControls, useAppPreferences } from '@/components/providers/app-preferences'

const sectionLabels: Record<string, string> = {
  dashboard: 'Dashboard',
  notifications: 'Notifications',
  requests: 'Requests',
  announcements: 'Announcements',
  'grade-appeals': 'Grade Appeals',
  courses: 'Courses',
  timetable: 'Timetable',
  attendance: 'Attendance',
  grades: 'Grades',
  'internship-results': 'Internship Results',
  'degree-progress': 'Degree Progress',
  registration: 'Registration',
  fees: 'Fees',
  leaves: 'Leave Requests',
  'mark-attendance': 'Mark Attendance',
  'leave-reviews': 'Leave Reviews',
  admissions: 'Admissions',
  students: 'Students',
  documents: 'Documents',
  transcripts: 'Transcripts',
  workflow: 'Workflow',
  registrar: 'Registrar',
  analytics: 'Analytics',
  'at-risk': 'At-Risk Students',
  reports: 'Reports',
  users: 'Staff',
  settings: 'Settings',
  'audit-log': 'Audit Log',
  'academic-setup': 'Academic Setup',
  profile: 'My Profile',
}

function humanizeSegment(segment: string) {
  if (sectionLabels[segment]) return sectionLabels[segment]
  if (/^[a-z-]+$/i.test(segment) && segment.length <= 24) {
    return segment.charAt(0).toUpperCase() + segment.slice(1)
  }
  return 'Details'
}

export default function DashboardTopBar() {
  const [role, setRole] = useState('')
  const [fullName, setFullName] = useState('')
  const [photoKey, setPhotoKey] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const { translate } = useAppPreferences()
  const pathname = usePathname()

  useEffect(() => {
    const loadProfile = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setLoaded(true)
        return
      }
      const { data: profile } = await supabase
        .from('users')
        .select('role, full_name, photo_key')
        .eq('id', user.id)
        .single()
      if (profile) {
        setRole(profile.role)
        setFullName(profile.full_name || user.email || '')
        setPhotoKey(profile.photo_key || null)
      }
      setLoaded(true)
    }
    void loadProfile()
  }, [])

  const segments = (pathname ?? '').split('/').filter(Boolean)
  const trail = segments.length > 1
    ? segments.slice(1).map(humanizeSegment)
    : [sectionLabels.dashboard]

  return (
    <header className="relative hidden items-center justify-between gap-3 border-b lg:flex border-slate-200/80 bg-white/80 px-4 py-2.5 backdrop-blur-xl sm:px-6 lg:sticky lg:top-0 lg:z-30 lg:px-8 dark:border-slate-800/80 dark:bg-slate-900/80">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-emerald-500/40 to-transparent" />

      {/* Location trail */}
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5">
        <Link
          href="/dashboard"
          className="flex shrink-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-slate-500 transition-colors hover:text-emerald-800 dark:text-slate-400 dark:hover:text-emerald-300"
          aria-label={translate('Dashboard')}
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          <span className="hidden text-[11px] font-semibold uppercase tracking-[0.16em] sm:inline">KïTH</span>
        </Link>
        {trail.map((label, index) => {
          const isLast = index === trail.length - 1
          return (
            <span key={`${label}-${index}`} className="flex min-w-0 items-center gap-1.5">
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <span
                className={`truncate text-sm ${
                  isLast
                    ? 'font-semibold text-slate-900 dark:text-slate-100'
                    : 'font-medium text-slate-500 dark:text-slate-400'
                }`}
                aria-current={isLast ? 'page' : undefined}
              >
                {translate(label)}
              </span>
            </span>
          )
        })}
      </nav>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        {/* Segmented control rail */}
        <div className="flex items-center gap-1 rounded-full border border-slate-200/90 bg-white/70 p-1 shadow-sm shadow-slate-200/50 dark:border-slate-700/80 dark:bg-slate-800/50 dark:shadow-none">
          <AppPreferenceControls variant="seamless" />
        </div>

        <span className="hidden h-6 w-px bg-slate-200 sm:block dark:bg-slate-700" aria-hidden="true" />

        <Link
          href="/dashboard/profile"
          aria-label={translate('My Profile')}
          className="group flex min-w-0 items-center gap-2.5 rounded-full py-1 pl-1 pr-1 transition-colors hover:bg-slate-50 sm:pr-3 dark:hover:bg-slate-800"
        >
          <span className="rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 p-[2px] shadow-sm ring-1 ring-emerald-500/20">
            <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-white text-sm font-bold uppercase text-emerald-800 dark:bg-slate-900 dark:text-emerald-300">
              {photoKey ? (
                <img
                  src={`/api/profile-photo?key=${encodeURIComponent(photoKey)}`}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                loaded ? (fullName || '?').charAt(0).toUpperCase() : ''
              )}
            </span>
          </span>
          <span className="hidden min-w-0 text-left sm:block">
            <span className="block max-w-32 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              {loaded ? fullName || translate('My Profile') : '…'}
            </span>
            {role && (
              <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-px text-[10px] font-semibold uppercase tracking-[0.08em] text-emerald-800 ring-1 ring-inset ring-emerald-600/10 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-400/20">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                {role}
              </span>
            )}
          </span>
        </Link>
      </div>
    </header>
  )
}
