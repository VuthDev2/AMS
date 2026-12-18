'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  BriefcaseBusiness,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  FileText,
  GraduationCap,
  ListChecks,
  Megaphone,
  UserPlus,
  Users,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { firstRelation, type Relationship } from '@/lib/supabase/relations'
import { ACADEMIC_FACULTIES, ALL_MAJORS, facultyForMajor } from '@/lib/students-import'
import { gradePointFromPercentage } from '@/lib/grades'

const moduleLinks = [
  { href: '/dashboard/admissions', title: 'Admissions', description: 'Review applications and make decisions.', icon: UserPlus, roles: ['ADMIN', 'STAFF', 'ADMISSION_STAFF', 'HOD'] },
  { href: '/dashboard/students', title: 'Student records', description: 'Find student profiles and program details.', icon: Users, roles: ['ADMIN', 'STAFF', 'ADMISSION_STAFF', 'HOD'] },
  { href: '/dashboard/courses', title: 'Courses & enrollment', description: 'Manage course offerings and enrollment.', icon: BookOpen, roles: ['ADMIN', 'STAFF', 'HOD', 'LECTURER', 'STUDENT'] },
  { href: '/dashboard/grades', title: 'My grades', description: 'Review academic results and internship scores.', icon: GraduationCap, roles: ['STUDENT'] },
  { href: '/dashboard/grades', title: 'Grade entry', description: 'Enter or review course grades.', icon: GraduationCap, roles: ['LECTURER'] },
  { href: '/dashboard/internship-results', title: 'Internship evaluations', description: 'Draft and publish student internship results.', icon: BriefcaseBusiness, roles: ['ADMIN', 'STAFF', 'HOD'] },
  { href: '/dashboard/fees', title: 'Fees & payments', description: 'View balances or record payments.', icon: CreditCard, roles: ['ADMIN', 'STAFF', 'HOD', 'STUDENT'] },
  { href: '/dashboard/attendance', title: 'Attendance', description: 'Review attendance and leave activity.', icon: ClipboardCheck, roles: ['STUDENT'] },
  { href: '/dashboard/mark-attendance', title: 'Mark attendance', description: 'Record attendance for an assigned course.', icon: ClipboardCheck, roles: ['LECTURER'] },
]

const STAFF_ROLES = ['ADMIN', 'STAFF', 'ADMISSION_STAFF', 'HOD']
const DAY_MS = 86_400_000

interface StudentRow {
  program: string | null
  status: string
}

interface StudentProfile {
  student_id_number: string | null
  program: string | null
  year_level: number | null
  batch: number | null
}

interface TeachingClass {
  id: string
  course_code: string
  course_name: string
  semester: string
}

interface AcademicTerm {
  code: string
  name: string
  starts_on: string
  ends_on: string
}

interface Announcement {
  id: string
  title: string
  body: string
  created_at: string
  users?: Relationship<{ full_name: string }>
}

interface StatCard {
  label: string
  value: string
  helper: string
  icon: typeof Users
}

function parseDate(value: string) {
  return new Date(`${value}T00:00:00`)
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * DAY_MS)
}

function formatShortDate(date: Date) {
  return `${date.getDate()} ${date.toLocaleDateString('en-US', { month: 'short' })}`
}

function formatDate(date: Date) {
  return `${formatShortDate(date)} ${date.getFullYear()}`
}

interface Milestone {
  label: string
  date: Date
}

function buildMilestones(term: AcademicTerm): { milestones: Milestone[]; totalWeeks: number } {
  const start = parseDate(term.starts_on)
  const end = parseDate(term.ends_on)
  const totalWeeks = Math.max(1, Math.round((end.getTime() - start.getTime()) / (7 * DAY_MS)))
  const midterm = addDays(start, Math.floor(totalWeeks / 2) * 7)
  const finalExams = addDays(end, -14)
  return {
    totalWeeks,
    milestones: [
      { label: 'Term begins', date: start },
      { label: 'Add / drop deadline', date: addDays(start, 14) },
      { label: 'Midterm assessments', date: midterm },
      { label: 'Final examinations begin', date: finalExams },
      { label: 'Term ends', date: end },
      { label: 'Grades due to registrar', date: addDays(end, 7) },
    ],
  }
}

function SectionHeading({ icon: Icon, title, subtitle }: { icon: typeof Users; title: string; subtitle: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
        <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">{subtitle}</p>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const [role, setRole] = useState('')
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [stats, setStats] = useState<StatCard[]>([])

  const [now, setNow] = useState<Date | null>(null)
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [studentRows, setStudentRows] = useState<StudentRow[]>([])
  const [queue, setQueue] = useState({ applications: 0, leaves: 0, appeals: 0, unassigned: 0 })
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null)
  const [teachingClasses, setTeachingClasses] = useState<TeachingClass[]>([])
  const [teachingDepartment, setTeachingDepartment] = useState('')

  useEffect(() => {
    const loadDashboard = async () => {
      setNow(new Date())
      const supabase = createClient()
      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (userError) {
        setError(userError.message)
        setLoading(false)
        return
      }
      if (!user) {
        setError('Sign in to access your dashboard.')
        setLoading(false)
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('users')
        .select('role, full_name')
        .eq('id', user.id)
        .single()

      if (profileError || !profile) {
        setError(profileError?.message || 'Profile not found.')
        setLoading(false)
        return
      }

      setRole(profile.role)
      setName(profile.full_name || user.email || '')

      const [termResult, announcementResult] = await Promise.all([
        supabase
          .from('academic_terms')
          .select('code, name, starts_on, ends_on')
          .eq('is_current', true)
          .maybeSingle(),
        supabase
          .from('announcements')
          .select('id, title, body, created_at, users:created_by(full_name)')
          .order('created_at', { ascending: false })
          .limit(3),
      ])
      if (termResult.data) setTerm(termResult.data as AcademicTerm)
      setAnnouncements((announcementResult.data as Announcement[]) ?? [])

      try {
        if (profile.role === 'STUDENT') {
          const { data: student } = await supabase
            .from('students')
            .select('id, student_id_number, program, year_level, batch')
            .eq('user_id', user.id)
            .maybeSingle()
          const studentId = student?.id
          const cards: StatCard[] = []
          if (studentId) {
            setStudentProfile({
              student_id_number: student?.student_id_number ?? null,
              program: student?.program ?? null,
              year_level: student?.year_level ?? null,
              batch: student?.batch ?? null,
            })
            const [{ count: enrolled }, { data: reports }, { count: pendingLeaves }] = await Promise.all([
              supabase.from('class_enrollments').select('id', { count: 'exact', head: true }).eq('student_id', studentId).eq('status', 'ENROLLED'),
              supabase.from('attendance_reports').select('percentage').eq('student_id', studentId),
              supabase.from('leave_requests').select('id', { count: 'exact', head: true }).eq('student_id', studentId).eq('status', 'PENDING'),
            ])
            const avgAttendance = reports && reports.length
              ? Math.round(reports.reduce((sum: number, r: { percentage: number | null }) => sum + Number(r.percentage || 0), 0) / reports.length)
              : 0
            const { data: grades } = await supabase
              .from('course_grades')
              .select('score, max_score, course:classes(credits)')
              .eq('student_id', studentId)
            const gradeTotals = ((grades ?? []) as Array<{
              score: number | null
              max_score: number | null
              course: Relationship<{ credits: number | null }>
            }>).reduce((totals, grade) => {
              const percentage = Number(grade.max_score) > 0
                ? (Number(grade.score) / Number(grade.max_score)) * 100
                : 0
              const credits = Number(firstRelation(grade.course)?.credits ?? 3)
              totals.credits += credits
              totals.points += gradePointFromPercentage(percentage) * credits
              return totals
            }, { credits: 0, points: 0 })
            const cgpa = gradeTotals.credits
              ? (gradeTotals.points / gradeTotals.credits).toFixed(2)
              : '0.00'
            cards.push({ label: 'Enrolled courses', value: String(enrolled ?? 0), helper: 'Registered this term', icon: BookOpen })
            cards.push({ label: 'Average attendance', value: `${avgAttendance}%`, helper: 'Across recorded sessions', icon: ClipboardCheck })
            cards.push({ label: 'CGPA (approx.)', value: String(cgpa), helper: 'Weighted, 4.00 scale', icon: GraduationCap })
            cards.push({ label: 'Pending leaves', value: String(pendingLeaves ?? 0), helper: 'Awaiting a decision', icon: CalendarCheck })
          }
          setStats(cards)
        } else if (profile.role === 'LECTURER') {
          const { data: lecturer } = await supabase
            .from('lecturers')
            .select('id, department')
            .eq('user_id', user.id)
            .maybeSingle()
          setTeachingDepartment(lecturer?.department ?? '')
          const cards: StatCard[] = []
          if (lecturer?.id) {
            const [{ count: assignedClasses }, { data: classes }] = await Promise.all([
              supabase.from('classes').select('id', { count: 'exact', head: true }).eq('lecturer_id', lecturer.id),
              supabase.from('classes').select('id, course_code, course_name, semester').eq('lecturer_id', lecturer.id).order('course_code').limit(5),
            ])
            setTeachingClasses((classes as TeachingClass[]) ?? [])
            cards.push({ label: 'Assigned classes', value: String(assignedClasses ?? 0), helper: 'Current teaching load', icon: BookOpen })
          }
          const [{ count: pendingLeaves }, { count: pendingAppeals }] = await Promise.all([
            supabase.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'PENDING'),
            supabase.from('grade_appeals').select('id', { count: 'exact', head: true }).eq('status', 'PENDING'),
          ])
          cards.push({ label: 'Leave reviews', value: String(pendingLeaves ?? 0), helper: 'Requests awaiting review', icon: CalendarCheck })
          cards.push({ label: 'Grade appeals', value: String(pendingAppeals ?? 0), helper: 'Awaiting a response', icon: FileText })
          setStats(cards)
        } else {
          const [studentsResult, classesResult, applicationsResult, leavesResult, appealsResult] = await Promise.all([
            supabase.from('students').select('program, status'),
            supabase.from('classes').select('id', { count: 'exact', head: true }),
            supabase.from('student_applications').select('id', { count: 'exact', head: true }).eq('status', 'PENDING'),
            supabase.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'PENDING'),
            supabase.from('grade_appeals').select('id', { count: 'exact', head: true }).eq('status', 'PENDING'),
          ])
          const rows = (studentsResult.data as StudentRow[]) ?? []
          setStudentRows(rows)
          const active = rows.filter((student) => student.status === 'ACTIVE')
          const unassigned = active.filter((student) => !student.program?.trim()).length
          setQueue({
            applications: applicationsResult.count ?? 0,
            leaves: leavesResult.count ?? 0,
            appeals: appealsResult.count ?? 0,
            unassigned,
          })
          setStats([
            { label: 'Students', value: String(rows.length), helper: `${active.length} active this term`, icon: Users },
            { label: 'Course sections', value: String(classesResult.count ?? 0), helper: 'Across all departments', icon: BookOpen },
            { label: 'Applications', value: String(applicationsResult.count ?? 0), helper: 'Awaiting admission decision', icon: FileText },
            { label: 'Leave requests', value: String(leavesResult.count ?? 0), helper: 'Awaiting review', icon: CalendarCheck },
          ])
        }
      } catch {
        setStats([])
      }

      setLoading(false)
    }
    void loadDashboard()
  }, [])

  const links = moduleLinks.filter((item) => item.roles.includes(role))
  const isStaff = STAFF_ROLES.includes(role)

  const termInfo = useMemo(() => {
    if (!term || !now) return null
    const start = parseDate(term.starts_on)
    const end = parseDate(term.ends_on)
    const { milestones, totalWeeks } = buildMilestones(term)
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const rawWeek = Math.floor((today.getTime() - start.getTime()) / (7 * DAY_MS)) + 1
    const week = Math.min(totalWeeks, Math.max(1, rawWeek))
    const totalDays = Math.max(1, end.getTime() - start.getTime())
    const percent = Math.min(100, Math.max(0, Math.round(((today.getTime() - start.getTime()) / totalDays) * 100)))
    const nextIndex = milestones.findIndex((milestone) => milestone.date >= today)
    const academicYear = start.getFullYear() === end.getFullYear()
      ? String(start.getFullYear())
      : `${start.getFullYear()}–${end.getFullYear()}`
    return { milestones, totalWeeks, week, percent, nextIndex, academicYear, start, end }
  }, [term, now])

  const programRows = useMemo(() => {
    const counts = new Map<string, number>()
    studentRows
      .filter((student) => student.status === 'ACTIVE')
      .forEach((student) => {
        const key = student.program?.trim() || 'Unassigned'
        counts.set(key, (counts.get(key) ?? 0) + 1)
      })
    const majors: readonly string[] = ALL_MAJORS
    const ordered: string[] = [...majors, 'Unassigned']
    const extras = [...counts.keys()].filter((key) => !ordered.includes(key)).sort()
    return [...ordered, ...extras]
      .map((program) => ({ program, count: counts.get(program) ?? 0 }))
      .filter((row) => row.count > 0 || majors.includes(row.program))
  }, [studentRows])

  const activeStudentCount = useMemo(
    () => studentRows.filter((student) => student.status === 'ACTIVE').length,
    [studentRows],
  )
  const maxProgramCount = Math.max(1, ...programRows.map((row) => row.count))

  const queueItems = [
    { label: 'Admission applications', description: 'Ready for an admission decision', count: queue.applications, href: '/dashboard/admissions', icon: UserPlus },
    { label: 'Leave requests', description: 'Submitted by students', count: queue.leaves, href: '/dashboard/leaves', icon: CalendarCheck },
    { label: 'Grade appeals', description: 'Pending review by the department', count: queue.appeals, href: '/dashboard/grade-appeals', icon: FileText },
    { label: 'Records without a program', description: 'Students missing a declared major', count: queue.unassigned, href: '/dashboard/students', icon: Users },
  ]

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={name ? <><LocalizedText>Welcome,</LocalizedText> {name}</> : <LocalizedText>Dashboard</LocalizedText>}
        description={
          <>
            <span className="block text-[13px] leading-5">
              {now ? now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''}
              {termInfo ? ` · ${termInfo.week} of ${termInfo.totalWeeks} teaching weeks complete` : ''}
            </span>
            {role === 'STUDENT' && (
              <span className="mt-0.5 block text-xs leading-5 text-slate-500 dark:text-slate-400">
                Find your courses, academic grades, and internship results in your student workspace.
              </span>
            )}
          </>
        }
      />

      {error && <Alert variant="destructive" className="mb-6 border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40"><AlertDescription>{error}</AlertDescription></Alert>}

      {loading ? (
        <div className="flex items-center gap-2 py-10 text-sm text-slate-600 dark:text-slate-400"><Spinner /> Loading your academic workspace…</div>
      ) : (
        <>
          {stats.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              {stats.map((stat) => {
                const Icon = stat.icon
                return (
                  <Card key={stat.label} className="flex flex-col p-3.5 sm:p-5">
                    <div className="flex items-start justify-between gap-2 sm:gap-3">
                      <p className="min-w-0 text-[11px] font-medium leading-4 text-slate-600 sm:text-[13px] dark:text-slate-400">{stat.label}</p>
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 sm:h-9 sm:w-9 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <Icon className="h-4 w-4" />
                      </span>
                    </div>
                    <p className="mt-2 truncate text-[1.35rem] font-semibold leading-none tracking-tight tabular-nums text-slate-900 sm:text-[1.75rem] dark:text-slate-100">{stat.value}</p>
                    <p className="mt-1.5 text-[11px] leading-4 text-slate-500 sm:mt-2 sm:text-xs sm:leading-5 dark:text-slate-400">{stat.helper}</p>
                  </Card>
                )
              })}
            </div>
          )}

          <div className="mt-4 sm:mt-6 grid gap-4 sm:gap-5 xl:grid-cols-3">
            <div className="space-y-4 sm:space-y-5 xl:col-span-2">
              {isStaff && (
                <Card className="p-4 sm:p-6">
                  <SectionHeading
                    icon={BarChart3}
                    title="Enrollment by program"
                    subtitle={`${activeStudentCount} active student ${activeStudentCount === 1 ? 'record' : 'records'} by declared major`}
                  />
                  <div className="mt-5 space-y-4">
                    {programRows.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400">No student records have been imported yet.</p>
                    ) : programRows.map((row) => {
                      const faculty = facultyForMajor(row.program)
                      const share = activeStudentCount ? Math.round((row.count / activeStudentCount) * 100) : 0
                      return (
                        <div key={row.program}>
                          <div className="mb-1.5 flex items-baseline justify-between gap-3">
                            <div className="flex min-w-0 items-baseline gap-2">
                              <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">{row.program}</p>
                              {faculty && (
                                <span className="hidden shrink-0 text-[11px] text-slate-400 sm:inline">{faculty}</span>
                              )}
                            </div>
                            <p className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                              {row.count} · {share}%
                            </p>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className={`h-full rounded-full ${faculty === 'Management' ? 'bg-teal-600' : faculty === 'Engineering' ? 'bg-emerald-700' : 'bg-slate-400'}`}
                              style={{ width: row.count === 0 ? '0%' : `${Math.max(3, (row.count / maxProgramCount) * 100)}%` }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1.5 border-t border-slate-100 pt-4 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    {ACADEMIC_FACULTIES.map((faculty) => (
                      <span key={faculty.name} className="flex items-center gap-1.5">
                        <span className={`h-2 w-2 rounded-full ${faculty.name === 'Engineering' ? 'bg-emerald-700' : 'bg-teal-600'}`} />
                        {faculty.name}
                      </span>
                    ))}
                    <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-slate-400" /> Other / unassigned</span>
                  </div>
                </Card>
              )}

              {role === 'STUDENT' && (
                <Card className="p-4 sm:p-6">
                  <SectionHeading icon={GraduationCap} title="Student profile" subtitle="Your academic record for this term" />
                  <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4">
                    <div>
                      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Student ID</dt>
                      <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">{studentProfile?.student_id_number || 'Not assigned'}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Program</dt>
                      <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">{studentProfile?.program || 'Not declared'}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Year level</dt>
                      <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">{studentProfile?.year_level ? `Year ${studentProfile.year_level}` : 'Not set'}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Batch</dt>
                      <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">{studentProfile?.batch ? `Batch ${studentProfile.batch}` : 'Not set'}</dd>
                    </div>
                  </dl>
                </Card>
              )}

              {role === 'LECTURER' && (
                <Card className="p-4 sm:p-6">
                  <SectionHeading
                    icon={BookOpen}
                    title="Teaching this term"
                    subtitle={teachingDepartment ? `Department of ${teachingDepartment}` : 'Your assigned course sections'}
                  />
                  {teachingClasses.length === 0 ? (
                    <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">No classes have been assigned to you yet.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                      {teachingClasses.map((course) => (
                        <li key={course.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{course.course_name}</p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{course.semester}</p>
                          </div>
                          <span className="shrink-0 rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {course.course_code}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              )}

              <Card className="p-4 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                    {role === 'STUDENT' ? 'Your student workspace' : 'Quick access'}
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{links.length} modules</span>
                </div>
                {links.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No modules are available for this account.</p>
                ) : (
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {links.map(({ href, title, description, icon: Icon }) => (
                      <Link
                        key={href}
                        href={href}
                        className="group flex items-center gap-3 rounded-xl border border-slate-200/80 px-3.5 py-3 transition-colors hover:border-emerald-200 hover:bg-emerald-50/50 dark:border-slate-800 dark:hover:border-emerald-900 dark:hover:bg-emerald-950/30"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors group-hover:bg-emerald-100 group-hover:text-emerald-800 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-emerald-950 dark:group-hover:text-emerald-300">
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-200">{title}</span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">{description}</span>
                        </span>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-300 transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-emerald-700 dark:group-hover:text-emerald-300" />
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            <div className="space-y-4 sm:space-y-5">
              {term && termInfo && (
                <Card className="p-4 sm:p-5">
                  <SectionHeading icon={CalendarDays} title="Term calendar" subtitle={term.name} />
                  <div className="mt-5">
                    <div className="flex items-baseline justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Week {termInfo.week} of {termInfo.totalWeeks}</span>
                      <span>{termInfo.percent}% complete</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className="h-full rounded-full bg-emerald-700" style={{ width: `${termInfo.percent}%` }} />
                    </div>
                  </div>
                  <ol className="mt-5">
                    {termInfo.milestones.map((milestone, index) => {
                      const done = termInfo.nextIndex === -1 || index < termInfo.nextIndex
                      const current = index === termInfo.nextIndex
                      return (
                        <li key={milestone.label} className="relative flex gap-3 pb-4 last:pb-0">
                          {index < termInfo.milestones.length - 1 && (
                            <span className="absolute left-[5px] top-3 h-full w-px bg-slate-200 dark:bg-slate-700" />
                          )}
                          <span className={`relative mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                            current
                              ? 'bg-emerald-600 ring-4 ring-emerald-100 dark:ring-emerald-950'
                              : done
                                ? 'bg-emerald-700/45'
                                : 'border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                          }`} />
                          <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                            <p className={`text-[13px] leading-5 ${done ? 'text-slate-500 dark:text-slate-400' : 'font-medium text-slate-900 dark:text-slate-100'}`}>
                              {milestone.label}
                            </p>
                            <p className="shrink-0 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">{formatShortDate(milestone.date)}</p>
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                </Card>
              )}

              {isStaff && (
                <Card className="p-4 sm:p-5">
                  <SectionHeading icon={ListChecks} title="Action queue" subtitle="Items awaiting an academic decision" />
                  <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                    {queueItems.map((item) => {
                      const Icon = item.icon
                      return (
                        <Link
                          key={item.label}
                          href={item.href}
                          className="group -mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium sm:text-[13px] text-slate-900 dark:text-slate-100">{item.label}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.description}</p>
                          </div>
                          <Badge variant={item.count > 0 ? 'warning' : 'success'}>
                            {item.count > 0 ? item.count : 'Clear'}
                          </Badge>
                        </Link>
                      )
                    })}
                  </div>
                </Card>
              )}

              <Card className="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <SectionHeading icon={Megaphone} title="Announcements" subtitle="Latest academic notices" />
                </div>
                {announcements.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No announcements have been published yet.</p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {announcements.map((announcement) => (
                      <li key={announcement.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-xs font-medium sm:text-[13px] leading-5 text-slate-900 dark:text-slate-100">{announcement.title}</p>
                          <span className="shrink-0 text-[11px] text-slate-400">{formatShortDate(new Date(announcement.created_at))}</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500 dark:text-slate-400">{announcement.body}</p>
                        {firstRelation(announcement.users)?.full_name && (
                          <p className="mt-1 text-[11px] text-slate-400">By {firstRelation(announcement.users)?.full_name}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <Link href="/dashboard/announcements" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:text-emerald-900 dark:text-emerald-300 dark:hover:text-emerald-200">
                  View all announcements <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
