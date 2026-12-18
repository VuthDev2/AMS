'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { AppPreferenceControls, useAppPreferences } from '@/components/providers/app-preferences'
import {
  Bell,
  BookOpen,
  BriefcaseBusiness,
  Calendar,
  ClipboardList,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  FileCheck,
  Landmark,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  ShieldCheck,
  Settings2,
  UserPlus,
  UserRound,
  Users,
  X,
} from 'lucide-react'

interface NavLink {
  href: string
  label: string
  icon: any
  /** Core links render at the top of the sidebar; 'more' links render at the bottom. */
  tier?: 'core' | 'more'
}

export default function DashboardNav() {
  const [role, setRole] = useState('')
  const [fullName, setFullName] = useState('')
  const [photoKey, setPhotoKey] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [mobileOpen, setMobileOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const router = useRouter()
  const pathname = usePathname()
  const { translate } = useAppPreferences()

  const refreshUnreadNotifications = async () => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { count } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false)
    setUnreadNotifications(count ?? 0)
  }

  useEffect(() => {
    const handleNotificationsChanged = () => { void refreshUnreadNotifications() }
    window.addEventListener('kit:notifications-changed', handleNotificationsChanged)
    return () => window.removeEventListener('kit:notifications-changed', handleNotificationsChanged)
  }, [])

  useEffect(() => {
    const loadProfile = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setLoading(false)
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
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false)
      setUnreadNotifications(count ?? 0)
      setLoading(false)
    }
    void loadProfile()
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const dialog = document.getElementById('mobile-navigation')
    const focusable = () => [...(dialog?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ) ?? [])]
    focusable()[0]?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false)
        return
      }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      menuButtonRef.current?.focus()
    }
  }, [mobileOpen])

  const getNavLinks = (): NavLink[] => {
    const common: NavLink[] = [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/dashboard/notifications', label: 'Notifications', icon: Bell, tier: 'more' },
      { href: '/dashboard/requests', label: 'Requests', icon: ClipboardList, tier: 'more' },
      { href: '/dashboard/announcements', label: 'Announcements', icon: Megaphone, tier: 'more' },
      { href: '/dashboard/grade-appeals', label: 'Grade Appeals', icon: MessageSquare, tier: 'more' },
    ]

    const byRole: Record<string, NavLink[]> = {
      STUDENT: [
        { href: '/dashboard/courses', label: 'My Courses', icon: BookOpen },
        { href: '/dashboard/timetable', label: 'Timetable', icon: Calendar },
        { href: '/dashboard/attendance', label: 'Attendance', icon: ClipboardCheck },
        { href: '/dashboard/grades', label: 'Grades', icon: GraduationCap },
        { href: '/dashboard/degree-progress', label: 'Degree Progress', icon: GraduationCap },
        { href: '/dashboard/registration', label: 'Registration', icon: UserPlus },
        { href: '/dashboard/fees', label: 'Fees', icon: CreditCard },
        { href: '/dashboard/leaves', label: 'Leave Requests', icon: ClipboardCheck, tier: 'more' },
      ],
      LECTURER: [
        { href: '/dashboard/courses', label: 'My Courses', icon: BookOpen },
        { href: '/dashboard/timetable', label: 'Timetable', icon: Calendar },
        { href: '/dashboard/attendance', label: 'Class Attendance', icon: ClipboardCheck },
        { href: '/dashboard/grades', label: 'Grade Entry', icon: GraduationCap },
        { href: '/dashboard/mark-attendance', label: 'Mark Attendance', icon: ClipboardCheck },
        { href: '/dashboard/leave-reviews', label: 'Leave Reviews', icon: ClipboardCheck, tier: 'more' },
      ],
      STAFF: [
        { href: '/dashboard/admissions', label: 'Admissions', icon: UserPlus },
        { href: '/dashboard/students', label: 'Students', icon: Users },
        { href: '/dashboard/courses', label: 'Courses & Enrollment', icon: BookOpen },
        { href: '/dashboard/timetable', label: 'Timetable', icon: Calendar },
        { href: '/dashboard/fees', label: 'Fees & Payments', icon: CreditCard },
        { href: '/dashboard/internship-results', label: 'Internship Results', icon: BriefcaseBusiness },
        { href: '/dashboard/documents', label: 'Documents', icon: BookOpen, tier: 'more' },
        { href: '/dashboard/transcripts', label: 'Transcripts', icon: FileCheck, tier: 'more' },
        { href: '/dashboard/workflow', label: 'Workflow', icon: ClipboardCheck, tier: 'more' },
        { href: '/dashboard/leaves', label: 'All Leave Requests', icon: ClipboardCheck, tier: 'more' },
      ],
      ADMISSION_STAFF: [
        { href: '/dashboard/admissions', label: 'Admissions', icon: UserPlus },
        { href: '/dashboard/students', label: 'Students', icon: Users },
        { href: '/dashboard/transcripts', label: 'Transcripts', icon: FileCheck, tier: 'more' },
      ],
      HOD: [
        { href: '/dashboard/admissions', label: 'Admissions', icon: UserPlus },
        { href: '/dashboard/students', label: 'Students', icon: Users },
        { href: '/dashboard/courses', label: 'Courses & Enrollment', icon: BookOpen },
        { href: '/dashboard/timetable', label: 'Timetable', icon: Calendar },
        { href: '/dashboard/fees', label: 'Fees & Payments', icon: CreditCard },
        { href: '/dashboard/internship-results', label: 'Internship Results', icon: BriefcaseBusiness },
        { href: '/dashboard/analytics', label: 'Analytics', icon: GraduationCap },
        { href: '/dashboard/at-risk', label: 'At-Risk Students', icon: Users },
        { href: '/dashboard/reports', label: 'Reports', icon: BookOpen },
        { href: '/dashboard/leaves', label: 'Leave Requests', icon: ClipboardCheck, tier: 'more' },
      ],
      ADMIN: [
        { href: '/dashboard/admissions', label: 'Admissions', icon: UserPlus },
        { href: '/dashboard/students', label: 'Students', icon: Users },
        { href: '/dashboard/courses', label: 'Courses & Enrollment', icon: BookOpen },
        { href: '/dashboard/timetable', label: 'Timetable', icon: Calendar },
        { href: '/dashboard/fees', label: 'Fees & Payments', icon: CreditCard },
        { href: '/dashboard/internship-results', label: 'Internship Results', icon: BriefcaseBusiness },
        { href: '/dashboard/users', label: 'Staff', icon: Users },
        { href: '/dashboard/leaves', label: 'Leave Requests', icon: ClipboardCheck, tier: 'more' },
        { href: '/dashboard/registrar', label: 'Registrar', icon: Landmark },
        { href: '/dashboard/settings', label: 'Settings', icon: BookOpen, tier: 'more' },
        { href: '/dashboard/audit-log', label: 'Audit Log', icon: ShieldCheck, tier: 'more' },
        { href: '/dashboard/academic-setup', label: 'Academic Setup', icon: Settings2, tier: 'more' },
      ],
    }

    return [
      ...common,
      ...(byRole[role] ?? []),
      { href: '/dashboard/profile', label: 'My Profile', icon: UserRound, tier: 'more' },
    ]
  }

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/auth/login')
  }

  const links = getNavLinks()
  const coreLinks = links.filter((link) => link.tier !== 'more')
  const moreLinks = links.filter((link) => link.tier === 'more')

  const renderNavLink = (link: NavLink) => {
    const Icon = link.icon
    const active = pathname === link.href || (link.href !== '/dashboard' && pathname.startsWith(`${link.href}/`))
    return (
      <Link
        key={link.href}
        href={link.href}
        onClick={() => setMobileOpen(false)}
        className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
          active
            ? 'bg-white text-[#12392e] shadow-sm'
            : 'text-emerald-50/75 hover:bg-white/10 hover:text-white'
        }`}
        aria-current={active ? 'page' : undefined}
      >
        {active && <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-emerald-600" />}
        <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-emerald-700' : 'text-emerald-100/70 group-hover:text-white'}`} />
        <span className="flex-1">{translate(link.label)}</span>
        {link.href === '/dashboard/notifications' && unreadNotifications > 0 && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-semibold text-white">
            {unreadNotifications > 9 ? '9+' : unreadNotifications}
          </span>
        )}
      </Link>
    )
  }

  const studentTabs: NavLink[] = [
    { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
    { href: '/dashboard/courses', label: 'Courses', icon: BookOpen },
    { href: '/dashboard/attendance', label: 'Attendance', icon: ClipboardCheck },
    { href: '/dashboard/grades', label: 'Grades', icon: GraduationCap },
  ]

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#12392e] text-white">
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
        <img src="/kith-mark.png" alt="" className="h-11 w-auto shrink-0 object-contain" />
        <span className="h-8 w-px shrink-0 bg-[#d8b74c]/50" />
        <p className="min-w-0 text-[14px] font-extrabold leading-[1.1] tracking-[-0.01em] text-white">
          Kirirom Institute
          <span className="mt-1 block text-[9.5px] font-bold uppercase leading-none tracking-[0.16em] text-[#d8b74c]">of Technology</span>
        </p>
      </div>

      <nav aria-label="Dashboard navigation" className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-1">{coreLinks.map(renderNavLink)}</div>
        {moreLinks.length > 0 && (
          <div className="mt-4 space-y-1 border-t border-white/10 pt-4">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-100/40">
              {translate('More')}
            </p>
            {moreLinks.map(renderNavLink)}
          </div>
        )}
      </nav>

      <div className="border-t border-white/10 p-4">
        <Button
          onClick={handleLogout}
          variant="outline"
          className="w-full justify-start gap-2 border-white/20 bg-white/5 text-sm text-white hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </Button>
      </div>
    </div>
  )

  if (loading) {
    return (
      <aside className="sticky top-0 hidden h-screen w-[17rem] shrink-0 border-r border-[#1e493d] bg-[#12392e] lg:block">
        <div className="flex items-center gap-3 px-4 py-4">
          <div className="h-12 w-9 shrink-0 animate-pulse rounded-lg bg-white/15" />
          <div className="h-3.5 w-36 animate-pulse rounded bg-white/15" />
        </div>
      </aside>
    )
  }

  return (
    <>
      {/* Mobile app bar */}
      <div className="sticky top-0 z-40 flex w-full shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3 py-2 backdrop-blur-xl lg:hidden dark:border-slate-800 dark:bg-slate-900/95">
        <Link
          href="/dashboard"
          className="flex min-w-0 items-center gap-2 rounded-lg px-1 py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700"
          aria-label="KïTH dashboard"
        >
          <img src="/kith-mark.png" alt="" className="h-8 w-auto shrink-0 object-contain" />
          <span className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-white">KïTH</span>
        </Link>
        <div className="flex shrink-0 items-center gap-0.5">
          <AppPreferenceControls variant="seamless" />
          <Link
            href="/dashboard/profile"
            aria-label={translate('My Profile')}
            className="ml-1 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700"
          >
            <span className="flex size-8 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 p-[2px]">
              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white text-xs font-bold uppercase text-emerald-800 dark:bg-slate-900 dark:text-emerald-300">
                {photoKey ? (
                  <img src={`/api/profile-photo?key=${encodeURIComponent(photoKey)}`} alt="" className="h-full w-full object-cover" />
                ) : (
                  (fullName || '?').charAt(0).toUpperCase()
                )}
              </span>
            </span>
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileOpen(true)}
            className="ml-0.5 flex size-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label={translate('Open menu')}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" className="absolute inset-0 h-full w-full cursor-default bg-black/40" onClick={() => setMobileOpen(false)} aria-label="Close menu" />
          <aside id="mobile-navigation" role="dialog" aria-modal="true" aria-label="Dashboard navigation" className="absolute left-0 top-0 h-full w-72 bg-[#12392e] shadow-xl">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[17rem] shrink-0 border-r border-[#1e493d] bg-[#12392e] lg:block">
        {SidebarContent}
      </aside>

      {/* Student mobile bottom tabs */}
      {role === 'STUDENT' && !mobileOpen && (
        <nav
          id="student-mobile-tabs"
          aria-label="Student quick links"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="mx-auto grid max-w-md grid-cols-5 items-stretch">
            {studentTabs.map((tab) => {
              const Icon = tab.icon
              const active = pathname === tab.href || (tab.href !== '/dashboard' && pathname.startsWith(`${tab.href}/`))
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex min-w-0 flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[10px] font-semibold transition-colors ${
                    active ? 'text-emerald-800 dark:text-emerald-300' : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <span
                    className={`absolute inset-x-3 top-0 h-0.5 rounded-full transition-opacity ${active ? 'bg-emerald-600 opacity-100' : 'opacity-0'}`}
                    aria-hidden="true"
                  />
                  <Icon className={`h-[18px] w-[18px] ${active ? 'text-emerald-700 dark:text-emerald-300' : ''}`} aria-hidden="true" />
                  <span className="max-w-full truncate">{translate(tab.label)}</span>
                </Link>
              )
            })}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open all modules"
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation"
              className="relative flex min-w-0 flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[10px] font-semibold text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              <span className="relative">
                <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-1.5 -top-1 size-2 rounded-full bg-red-600 ring-2 ring-white dark:ring-slate-900" />
                )}
              </span>
              <span>More</span>
            </button>
          </div>
        </nav>
      )}
    </>
  )
}
