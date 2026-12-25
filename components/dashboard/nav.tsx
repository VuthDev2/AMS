'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/button'
import { AppPreferenceControls, useAppPreferences } from '@/components/providers/app-preferences'
import {
  Award,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  Calendar,
  ChevronDown,
  ClipboardList,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  FileCheck,
  FileSpreadsheet,
  Landmark,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Network,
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
  /** Core links render in the primary horizontal bar; 'more' links render in the More menu. */
  tier?: 'core' | 'more'
}

const MAX_PRIMARY_TABS = 4

export default function DashboardNav() {
  const [role, setRole] = useState('')
  const [fullName, setFullName] = useState('')
  const [photoKey, setPhotoKey] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const profileMenuRef = useRef<HTMLDivElement>(null)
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
    if (!moreOpen && !profileOpen) return
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (moreOpen && moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        setMoreOpen(false)
      }
      if (profileOpen && profileMenuRef.current && !profileMenuRef.current.contains(target)) {
        setProfileOpen(false)
      }
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMoreOpen(false)
        setProfileOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [moreOpen, profileOpen])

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
        { href: '/dashboard/exams', label: 'Exams', icon: FileSpreadsheet },
        { href: '/dashboard/attendance', label: 'Attendance', icon: ClipboardCheck },
        { href: '/dashboard/grades', label: 'Grades', icon: GraduationCap },
        { href: '/dashboard/degree-progress', label: 'Degree Progress', icon: GraduationCap },
        { href: '/dashboard/graduation', label: 'Graduation', icon: Award, tier: 'more' },
        { href: '/dashboard/registration', label: 'Registration', icon: UserPlus },
        { href: '/dashboard/fees', label: 'Fees', icon: CreditCard },
        { href: '/dashboard/leaves', label: 'Leave Requests', icon: ClipboardCheck, tier: 'more' },
      ],
      LECTURER: [
        { href: '/dashboard/courses', label: 'My Courses', icon: BookOpen },
        { href: '/dashboard/timetable', label: 'Timetable', icon: Calendar },
        { href: '/dashboard/exams', label: 'Exams', icon: FileSpreadsheet },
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
        { href: '/dashboard/exams', label: 'Exams', icon: FileSpreadsheet },
        { href: '/dashboard/fees', label: 'Fees & Payments', icon: CreditCard },
        { href: '/dashboard/internship-results', label: 'Internship Results', icon: BriefcaseBusiness },
        { href: '/dashboard/documents', label: 'Documents', icon: BookOpen, tier: 'more' },
        { href: '/dashboard/transcripts', label: 'Transcripts', icon: FileCheck, tier: 'more' },
        { href: '/dashboard/graduation', label: 'Graduation', icon: Award, tier: 'more' },
        { href: '/dashboard/workflow', label: 'Workflow', icon: ClipboardCheck, tier: 'more' },
        { href: '/dashboard/integrations', label: 'Integrations', icon: Network, tier: 'more' },
        { href: '/dashboard/leaves', label: 'All Leave Requests', icon: ClipboardCheck, tier: 'more' },
      ],
      ADMISSION_STAFF: [
        { href: '/dashboard/admissions', label: 'Admissions', icon: UserPlus },
        { href: '/dashboard/students', label: 'Students', icon: Users },
        { href: '/dashboard/transcripts', label: 'Transcripts', icon: FileCheck, tier: 'more' },
        { href: '/dashboard/graduation', label: 'Graduation', icon: Award, tier: 'more' },
      ],
      HOD: [
        { href: '/dashboard/admissions', label: 'Admissions', icon: UserPlus },
        { href: '/dashboard/students', label: 'Students', icon: Users },
        { href: '/dashboard/courses', label: 'Courses & Enrollment', icon: BookOpen },
        { href: '/dashboard/timetable', label: 'Timetable', icon: Calendar },
        { href: '/dashboard/exams', label: 'Exams', icon: FileSpreadsheet },
        { href: '/dashboard/fees', label: 'Fees & Payments', icon: CreditCard },
        { href: '/dashboard/internship-results', label: 'Internship Results', icon: BriefcaseBusiness },
        { href: '/dashboard/analytics', label: 'Analytics', icon: GraduationCap },
        { href: '/dashboard/at-risk', label: 'At-Risk Students', icon: Users },
        { href: '/dashboard/reports', label: 'Reports', icon: BookOpen },
        { href: '/dashboard/integrations', label: 'Integrations', icon: Network, tier: 'more' },
        { href: '/dashboard/graduation', label: 'Graduation', icon: Award, tier: 'more' },
        { href: '/dashboard/leaves', label: 'Leave Requests', icon: ClipboardCheck, tier: 'more' },
      ],
      ADMIN: [
        { href: '/dashboard/admissions', label: 'Admissions', icon: UserPlus },
        { href: '/dashboard/students', label: 'Students', icon: Users },
        { href: '/dashboard/courses', label: 'Courses & Enrollment', icon: BookOpen },
        { href: '/dashboard/timetable', label: 'Timetable', icon: Calendar },
        { href: '/dashboard/exams', label: 'Exams', icon: FileSpreadsheet },
        { href: '/dashboard/fees', label: 'Fees & Payments', icon: CreditCard },
        { href: '/dashboard/internship-results', label: 'Internship Results', icon: BriefcaseBusiness },
        { href: '/dashboard/users', label: 'Staff', icon: Users },
        { href: '/dashboard/leaves', label: 'Leave Requests', icon: ClipboardCheck, tier: 'more' },
        { href: '/dashboard/registrar', label: 'Registrar', icon: Landmark },
        { href: '/dashboard/graduation', label: 'Graduation', icon: Award, tier: 'more' },
        { href: '/dashboard/settings', label: 'Settings', icon: BookOpen, tier: 'more' },
        { href: '/dashboard/audit-log', label: 'Audit Log', icon: ShieldCheck, tier: 'more' },
        { href: '/dashboard/integrations', label: 'Integrations', icon: Network, tier: 'more' },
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

  const isLinkActive = (href: string) =>
    pathname === href || (href !== '/dashboard' && pathname.startsWith(`${href}/`))

  const links = getNavLinks()
  const coreLinks = links.filter((link) => link.tier !== 'more')
  const moreLinks = links.filter((link) => link.tier === 'more')

  const primaryDesktopLinks = coreLinks.slice(0, MAX_PRIMARY_TABS)
  const overflowCoreLinks = coreLinks.slice(MAX_PRIMARY_TABS)
  const overflowMoreLinks = moreLinks.filter(
    (link) => link.href !== '/dashboard/notifications' && link.href !== '/dashboard/profile',
  )
  const overflowDesktopLinks = [...overflowCoreLinks, ...overflowMoreLinks]
  const isOverflowActive = overflowDesktopLinks.some((link) => isLinkActive(link.href))

  const renderMobileNavLink = (link: NavLink) => {
    const Icon = link.icon
    const active = isLinkActive(link.href)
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

  const MobileDrawerContent = (
    <div className="flex h-full flex-col bg-[#12392e] text-white">
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
        <img src="/kith-mark.png" alt="" className="h-11 w-auto shrink-0 object-contain" />
        <span className="h-8 w-px shrink-0 bg-[#d8b74c]/50" />
        <p className="min-w-0 text-[14px] font-extrabold leading-[1.1] tracking-[-0.01em] text-white">
          Kirirom Institute
          <span className="mt-1 block text-[9.5px] font-bold uppercase leading-none tracking-[0.16em] text-[#d8b74c]">of Technology</span>
        </p>
      </div>

      <nav aria-label="Mobile dashboard navigation" className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-1">{coreLinks.map(renderMobileNavLink)}</div>
        {moreLinks.length > 0 && (
          <div className="mt-4 space-y-1 border-t border-white/10 pt-4">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-100/40">
              {translate('More')}
            </p>
            {moreLinks.map(renderMobileNavLink)}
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
      <header className="sticky top-0 z-40 hidden border-b border-[#e1e8e3] bg-white/95 backdrop-blur-xl lg:block dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-7 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-16 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            </div>
            <div className="flex items-center gap-2">
              <div className="h-7 w-20 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
              <div className="h-7 w-20 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
              <div className="h-7 w-20 animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" />
            </div>
          </div>
          <div className="h-8 w-36 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        </div>
      </header>
    )
  }

  return (
    <>
      {/* Mobile app bar */}
      <div className="sticky top-0 z-40 flex w-full shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3 py-2 backdrop-blur-xl lg:hidden print:hidden dark:border-slate-800 dark:bg-slate-900/95">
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
            {MobileDrawerContent}
          </aside>
        </div>
      )}

      {/* Desktop single-row horizontal navbar */}
      <header className="sticky top-0 z-40 hidden border-b border-[#e1e8e3] bg-white/95 backdrop-blur-xl lg:block print:hidden dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto grid h-14 max-w-[1600px] grid-cols-[auto_1fr_auto] items-center gap-4 px-6">
          {/* Left: Full School Name with Highlighted Brand Colors */}
          <Link
            href="/dashboard"
            className="flex shrink-0 items-center gap-2.5 rounded-lg py-1 pr-1 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            <img src="/kith-mark.png" alt="" className="h-8 w-auto shrink-0 object-contain" />
            <span className="h-5 w-px shrink-0 bg-[#d8b74c]/70" />
            <span className="whitespace-nowrap text-[14px] font-extrabold tracking-tight text-[#17634e] dark:text-emerald-400">
              Kirirom Institute of{' '}
              <span className="text-[#c89b1c] dark:text-[#e6c14c]">
                Technology
              </span>
            </span>
          </Link>

          {/* Center: Horizontal Navigation */}
          <nav aria-label="Dashboard navigation" className="flex h-14 items-stretch justify-center gap-0.5">
              {primaryDesktopLinks.map((link) => {
                const Icon = link.icon
                const active = isLinkActive(link.href)
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={active ? 'page' : undefined}
                    className="group relative flex items-center px-0.5 text-[13px]"
                  >
                    <span
                      className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 transition-colors ${
                        active
                          ? 'font-semibold text-[#12392e] dark:text-white'
                          : 'font-medium text-slate-600 group-hover:bg-slate-100/80 group-hover:text-slate-900 dark:text-slate-300 dark:group-hover:bg-slate-800/70 dark:group-hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          active
                            ? 'text-[#17634e] dark:text-emerald-400'
                            : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{translate(link.label)}</span>
                    </span>
                    {active && (
                      <span
                        className="absolute inset-x-2.5 bottom-0 h-0.5 rounded-t-full bg-[#17634e] dark:bg-emerald-400"
                        aria-hidden="true"
                      />
                    )}
                  </Link>
                )
              })}

              {overflowDesktopLinks.length > 0 && (
                <div ref={moreMenuRef} className="relative flex items-center px-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen((prev) => !prev)
                      setProfileOpen(false)
                    }}
                    aria-expanded={moreOpen}
                    aria-haspopup="menu"
                    className={`flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] transition-colors ${
                      isOverflowActive || moreOpen
                        ? 'bg-[#e8f1ec]/80 font-semibold text-[#17634e] dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'font-medium text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                    }`}
                  >
                    <span>{translate('More')}</span>
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-150 ${moreOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  {isOverflowActive && (
                    <span
                      className="absolute inset-x-2.5 bottom-0 h-0.5 rounded-t-full bg-[#17634e] dark:bg-emerald-400"
                      aria-hidden="true"
                    />
                  )}

                  {moreOpen && (
                    <div
                      role="menu"
                      className={`absolute left-0 top-full mt-1.5 rounded-xl border border-[#e1e8e3] bg-white p-2 shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900 ${
                        overflowDesktopLinks.length >= 6 ? 'w-[420px]' : 'w-60'
                      }`}
                    >
                      {overflowCoreLinks.length > 0 && (
                        <div className="mb-2">
                          <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            {translate('Modules')}
                          </p>
                          <div className={`grid gap-0.5 ${overflowDesktopLinks.length >= 6 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                            {overflowCoreLinks.map((link) => {
                              const Icon = link.icon
                              const active = isLinkActive(link.href)
                              return (
                                <Link
                                  key={link.href}
                                  href={link.href}
                                  role="menuitem"
                                  onClick={() => setMoreOpen(false)}
                                  aria-current={active ? 'page' : undefined}
                                  className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors ${
                                    active
                                      ? 'bg-[#e8f1ec] font-semibold text-[#17634e] dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'font-medium text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#17634e] dark:text-emerald-300' : 'text-slate-400'}`} aria-hidden="true" />
                                  <span className="truncate">{translate(link.label)}</span>
                                </Link>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {overflowMoreLinks.length > 0 && (
                        <div className={overflowCoreLinks.length > 0 ? 'border-t border-slate-100 pt-2 dark:border-slate-800' : ''}>
                          <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            {translate('Workspace & System')}
                          </p>
                          <div className={`grid gap-0.5 ${overflowDesktopLinks.length >= 6 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                            {overflowMoreLinks.map((link) => {
                              const Icon = link.icon
                              const active = isLinkActive(link.href)
                              return (
                                <Link
                                  key={link.href}
                                  href={link.href}
                                  role="menuitem"
                                  onClick={() => setMoreOpen(false)}
                                  aria-current={active ? 'page' : undefined}
                                  className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors ${
                                    active
                                      ? 'bg-[#e8f1ec] font-semibold text-[#17634e] dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'font-medium text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#17634e] dark:text-emerald-300' : 'text-slate-400'}`} aria-hidden="true" />
                                  <span className="truncate">{translate(link.label)}</span>
                                </Link>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </nav>

          {/* Right: Borderless, compact utility cluster */}
          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/dashboard/notifications"
              aria-label={translate('Notifications')}
              className={`relative flex size-8 items-center justify-center rounded-lg transition-colors ${
                isLinkActive('/dashboard/notifications')
                  ? 'bg-[#e8f1ec] text-[#17634e] dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadNotifications > 0 && (
                <span className="absolute right-1 top-1 inline-flex h-2 w-2 rounded-full bg-red-600 ring-2 ring-white dark:ring-slate-900" />
              )}
            </Link>

            <AppPreferenceControls variant="seamless" />

            <span className="mx-1 h-5 w-px bg-[#e1e8e3] dark:bg-slate-800" aria-hidden="true" />

            {/* Profile & Account Dropdown */}
            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((prev) => !prev)
                  setMoreOpen(false)
                }}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                className="flex h-8 items-center gap-2 rounded-lg px-1.5 transition-colors hover:bg-slate-100/90 dark:hover:bg-slate-800"
              >
                <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#17634e] text-xs font-bold uppercase text-white">
                  {photoKey ? (
                    <img src={`/api/profile-photo?key=${encodeURIComponent(photoKey)}`} alt="" className="h-full w-full object-cover" />
                  ) : (
                    (fullName || '?').charAt(0).toUpperCase()
                  )}
                </span>
                <span className="hidden max-w-28 truncate text-[13px] font-semibold text-slate-800 xl:block dark:text-slate-100">
                  {fullName || translate('My Profile')}
                </span>
                <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-150 ${profileOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>

              {profileOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-2 w-56 rounded-xl border border-[#e1e8e3] bg-white p-1.5 shadow-lg shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="px-3 py-2">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {fullName || translate('My Profile')}
                    </p>
                    {role && (
                      <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#17634e] dark:text-emerald-400">
                        {role}
                      </p>
                    )}
                  </div>
                  <div className="my-1 h-px bg-slate-100 dark:bg-slate-800" />
                  <Link
                    href="/dashboard/profile"
                    role="menuitem"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-[#e8f1ec] hover:text-[#17634e] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <UserRound className="h-4 w-4" />
                    {translate('My Profile')}
                  </Link>
                  <div className="my-1 h-px bg-slate-100 dark:bg-slate-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Student mobile bottom tabs */}
      {role === 'STUDENT' && !mobileOpen && (
        <nav
          id="student-mobile-tabs"
          aria-label="Student quick links"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur lg:hidden print:hidden dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="mx-auto grid max-w-md grid-cols-5 items-stretch">
            {studentTabs.map((tab) => {
              const Icon = tab.icon
              const active = isLinkActive(tab.href)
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
