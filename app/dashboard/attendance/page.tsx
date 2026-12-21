'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CalendarCheck, ClipboardCheck, QrCode, UserCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { LocalizedText } from '@/components/providers/app-preferences'

interface AttendanceRecord {
  id: string
  class_id: string
  course_name: string
  course_code: string
  semester: string
  percentage: number
  status: string
  total_classes: number
  attended: number
  absent: number
  late: number
  sessions: SessionAttendance[]
}

interface SessionAttendance {
  id: string
  schedule_date: string
  time_start: string
  time_end: string
  room: string | null
  status: 'PRESENT' | 'ABSENT' | 'LATE' | null
}

interface AcademicTerm {
  name: string
  starts_on: string
  ends_on: string
}

interface ClassAttendanceSummary {
  id: string
  course_code: string
  course_name: string
  semester: string
  enrolled: number
  averageAttendance: number
  atRisk: number
  sessions: number
}

function formatTermDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  return `${date.getDate()} ${date.toLocaleDateString('en-US', { month: 'short' })} ${date.getFullYear()}`
}

function formatSessionDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function formatSessionTime(value: string) {
  return value.slice(0, 5)
}

function semesterYear(semester: string) {
  const match = semester.match(/(\d{4})/)
  return match ? Number(match[1]) : 0
}

const STATUS_STYLES: Record<string, { label: string; variant: 'success' | 'warning' | 'destructive' | 'secondary' }> = {
  OK: { label: 'Good standing', variant: 'success' },
  AT_RISK: { label: 'At risk', variant: 'warning' },
  CRITICAL: { label: 'Critical', variant: 'destructive' },
}

function percentageColor(percentage: number) {
  if (percentage >= 75) return 'text-emerald-800 dark:text-emerald-300'
  if (percentage >= 60) return 'text-amber-600 dark:text-amber-400'
  return 'text-red-600 dark:text-red-400'
}

function barColor(percentage: number) {
  if (percentage >= 75) return 'bg-emerald-700'
  if (percentage >= 60) return 'bg-amber-500'
  return 'bg-red-500'
}

function getSessionStatus(session: SessionAttendance, now: Date) {
  if (session.status === 'PRESENT') return { label: 'Present', variant: 'success' as const }
  if (session.status === 'ABSENT') return { label: 'Absent', variant: 'destructive' as const }
  if (session.status === 'LATE') return { label: 'Late', variant: 'warning' as const }

  const sessionEnd = new Date(`${session.schedule_date}T${session.time_end}`)
  return sessionEnd < now
    ? { label: 'Not marked', variant: 'warning' as const }
    : { label: 'Upcoming', variant: 'secondary' as const }
}

function CourseAttendanceCard({ record }: { record: AttendanceRecord }) {
  const status = STATUS_STYLES[record.status] ?? { label: record.status, variant: 'secondary' as const }
  const rate = record.total_classes > 0 ? (record.attended / record.total_classes) * 100 : 0
  const now = new Date()
  const present = Math.max(0, record.attended - record.late)
  return (
    <Card className="min-w-0 overflow-hidden p-0">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 p-4 sm:flex-row sm:items-start sm:px-5 sm:py-4 dark:border-slate-800 dark:bg-slate-800/30">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-white px-2 py-1 font-mono text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
              {record.course_code}
            </span>
            <Badge variant="secondary">{record.semester}</Badge>
          </div>
          <h3 className="mt-2 text-base font-semibold leading-6 text-slate-900 dark:text-slate-100">{record.course_name}</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{record.sessions.length} scheduled sessions</p>
        </div>
        <Badge variant={status.variant} className="whitespace-nowrap">{status.label}</Badge>
      </div>

      <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)] lg:items-center">
        <div>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Attendance rate</p>
              <p className={`mt-1 text-3xl font-semibold leading-none tracking-tight ${percentageColor(record.percentage)}`}>
                {record.percentage.toFixed(1)}%
              </p>
            </div>
            <p className="text-right text-xs text-slate-500 dark:text-slate-400">
              {record.attended} attended
              <span className="block">of {record.total_classes} sessions so far</span>
            </p>
          </div>
          <div
            className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
            role="progressbar"
            aria-label={`${record.course_name} attendance rate`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, Math.max(0, record.percentage))}
          >
            <div className={`h-full rounded-full transition-[width] ${barColor(rate)}`} style={{ width: `${Math.min(100, Math.max(0, rate))}%` }} />
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-2.5">
          {[
            { label: 'Present', value: present, color: 'text-emerald-800 dark:text-emerald-300' },
            { label: 'Absent', value: record.absent, color: 'text-red-600 dark:text-red-400' },
            { label: 'Late', value: record.late, color: 'text-amber-600 dark:text-amber-400' },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-slate-200/80 bg-white px-3 py-3 dark:border-slate-800 dark:bg-slate-900">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{item.label}</dt>
              <dd className={`mt-1 text-xl font-semibold tabular-nums ${item.color}`}>{item.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <section aria-label={`Session-by-session attendance for ${record.course_name}`} className="border-t border-slate-200/80 px-4 py-4 sm:px-5 dark:border-slate-800">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Session history</h4>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Attendance for each scheduled class meeting</p>
          </div>
          <Badge variant="secondary">{record.sessions.length} sessions</Badge>
        </div>
        {record.sessions.length === 0 ? (
          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
            No sessions have been scheduled for this course yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 px-3 dark:divide-slate-800 dark:border-slate-800 sm:px-4">
            {record.sessions.map((session) => {
              const sessionStatus = getSessionStatus(session, now)
              return (
                <li key={session.id} className="flex items-center justify-between gap-3 py-3 first:pt-3 last:pb-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{formatSessionDate(session.schedule_date)}</p>
                      <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {formatSessionTime(session.time_start)}–{formatSessionTime(session.time_end)}
                      </p>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-slate-500 dark:text-slate-400">{session.room || 'Room not assigned'}</p>
                  </div>
                  <Badge variant={sessionStatus.variant} className="shrink-0">{sessionStatus.label}</Badge>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {record.percentage < 75 && (
        <div className="flex items-start gap-2.5 border-t border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/20 dark:text-amber-200 sm:px-5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <span className="font-semibold">Below the 75% requirement.</span> Attending upcoming sessions can improve your standing.
          </p>
        </div>
      )}
    </Card>
  )
}

export default function AttendancePage() {
  const [records, setRecords] = useState<AttendanceRecord[]>([])
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [semesterFilter, setSemesterFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [role, setRole] = useState('')
  const [classSummaries, setClassSummaries] = useState<ClassAttendanceSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [qrCode, setQrCode] = useState(() => {
    if (typeof window === 'undefined') return ''
    return new URLSearchParams(window.location.search).get('qr')?.toUpperCase() ?? ''
  })
  const [qrSubmitting, setQrSubmitting] = useState(false)
  const [qrMessage, setQrMessage] = useState<string | null>(null)

  const handleQrCheckIn = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!qrCode.trim()) return
    setQrSubmitting(true)
    setError(null)
    setQrMessage(null)
    const supabase = createClient()
    const { data, error: rpcError } = await supabase.rpc('check_in_with_qr', { p_code: qrCode.trim() })
    if (rpcError) {
      setError(rpcError.message)
    } else {
      const courseCode = (data as { course_code?: string } | null)?.course_code
      setQrMessage(`Checked in as PRESENT${courseCode ? ` for ${courseCode}` : ''}.`)
      setQrCode('')
    }
    setQrSubmitting(false)
  }

  useEffect(() => {
    const loadAttendance = async () => {
      const supabase = createClient()

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setLoading(false)
        return
      }

      const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
      setRole(profile?.role ?? '')

      const { data: termData } = await supabase
        .from('academic_terms')
        .select('name, starts_on, ends_on')
        .eq('is_current', true)
        .maybeSingle()
      if (termData) setTerm(termData as AcademicTerm)

      if (profile?.role !== 'STUDENT') {
        const { data: lecturer } = await supabase
          .from('lecturers')
          .select('id, department')
          .eq('user_id', user.id)
          .single()

        if (!lecturer?.id) {
          setLoading(false)
          return
        }

        const { data: classData } = await supabase
          .from('classes')
          .select('id, course_code, course_name, semester')
          .eq('lecturer_id', lecturer.id)
          .order('course_code')
        const classRows = (classData as { id: string; course_code: string; course_name: string; semester: string }[]) ?? []
        const classIds = classRows.map((course) => course.id)

        const [{ data: enrollmentData }, { data: reportData }] = await Promise.all([
          classIds.length
            ? supabase.from('class_enrollments').select('class_id').in('class_id', classIds).eq('status', 'ENROLLED')
            : Promise.resolve({ data: [] }),
          classIds.length
            ? supabase.from('attendance_reports').select('class_id, percentage, status, total_classes').in('class_id', classIds)
            : Promise.resolve({ data: [] }),
        ])

        const enrolledByClass = new Map<string, number>()
        for (const row of (enrollmentData ?? []) as { class_id: string }[]) {
          enrolledByClass.set(row.class_id, (enrolledByClass.get(row.class_id) ?? 0) + 1)
        }
        const reportsByClass = new Map<string, { percentage: number | null; status: string; total_classes: number | null }[]>()
        for (const row of (reportData ?? []) as { class_id: string; percentage: number | null; status: string; total_classes: number | null }[]) {
          const list = reportsByClass.get(row.class_id) ?? []
          list.push(row)
          reportsByClass.set(row.class_id, list)
        }

        setClassSummaries(classRows.map((course) => {
          const reps = reportsByClass.get(course.id) ?? []
          const averageAttendance = reps.length
            ? reps.reduce((sum, report) => sum + Number(report.percentage || 0), 0) / reps.length
            : 0
          return {
            id: course.id,
            course_code: course.course_code,
            course_name: course.course_name,
            semester: course.semester,
            enrolled: enrolledByClass.get(course.id) ?? 0,
            averageAttendance,
            atRisk: reps.filter((report) => report.status !== 'OK').length,
            sessions: reps.length ? Math.max(...reps.map((report) => Number(report.total_classes || 0))) : 0,
          }
        }))

        setLoading(false)
        return
      }

      const { data: student } = await supabase
        .from('students')
        .select('id')
        .eq('user_id', user.id)
        .single()

      if (!student) {
        setLoading(false)
        return
      }

      const { data: reports, error: reportsError } = await supabase
        .from('attendance_reports')
        .select('id, class_id, percentage, status, total_classes, attended, absent, late')
        .eq('student_id', student.id)
      if (reportsError) {
        setError(reportsError.message)
        setLoading(false)
        return
      }

      const classIds = Array.from(new Set((reports ?? []).map((report) => report.class_id).filter(Boolean)))
      const { data: classRows, error: classError } = classIds.length
        ? await supabase.from('classes').select('id, course_name, course_code, semester').in('id', classIds)
        : { data: [], error: null }
      if (classError) {
        setError(classError.message)
        setLoading(false)
        return
      }
      const classMap = new Map((classRows ?? []).map((course) => [course.id, course]))

      const { data: scheduleRows, error: scheduleError } = classIds.length
        ? await supabase
          .from('class_schedule')
          .select('id, class_id, schedule_date, time_start, time_end, room')
          .in('class_id', classIds)
          .order('schedule_date', { ascending: true })
          .order('time_start', { ascending: true })
        : { data: [], error: null }
      if (scheduleError) {
        setError(scheduleError.message)
        setLoading(false)
        return
      }

      const scheduleIds = (scheduleRows ?? []).map((session) => session.id)
      const { data: attendanceRows, error: attendanceError } = scheduleIds.length
        ? await supabase
          .from('attendance')
          .select('class_schedule_id, status')
          .eq('student_id', student.id)
          .in('class_schedule_id', scheduleIds)
        : { data: [], error: null }
      if (attendanceError) {
        setError(attendanceError.message)
        setLoading(false)
        return
      }

      const attendanceBySchedule = new Map(
        (attendanceRows ?? []).map((attendance) => [attendance.class_schedule_id, attendance.status as SessionAttendance['status']]),
      )
      const sessionsByClass = new Map<string, SessionAttendance[]>()
      for (const session of scheduleRows ?? []) {
        const sessions = sessionsByClass.get(session.class_id) ?? []
        sessions.push({
          id: session.id,
          schedule_date: session.schedule_date,
          time_start: session.time_start,
          time_end: session.time_end,
          room: session.room,
          status: attendanceBySchedule.get(session.id) ?? null,
        })
        sessionsByClass.set(session.class_id, sessions)
      }

      setRecords((reports ?? []).map((report) => {
        const course = classMap.get(report.class_id)
        return {
          id: report.id,
          class_id: report.class_id,
          course_name: course?.course_name || 'Unknown course',
          course_code: course?.course_code || 'N/A',
          semester: course?.semester || 'Unspecified term',
          percentage: Number(report.percentage || 0),
          status: report.status,
          total_classes: Number(report.total_classes || 0),
          attended: Number(report.attended || 0),
          absent: Number(report.absent || 0),
          late: Number(report.late || 0),
          sessions: sessionsByClass.get(report.class_id) ?? [],
        }
      }))

      setLoading(false)
    }

    void loadAttendance()
  }, [])

  const semesters = useMemo(
    () => [...new Set(records.map((record) => record.semester))]
      .sort((a, b) => semesterYear(b) - semesterYear(a) || b.localeCompare(a)),
    [records],
  )

  const filtered = useMemo(
    () => semesterFilter === 'all'
      ? records
      : records.filter((record) => record.semester === semesterFilter),
    [records, semesterFilter],
  )

  const grouped = useMemo(() => {
    const groups = new Map<string, AttendanceRecord[]>()
    filtered.forEach((record) => {
      const group = groups.get(record.semester) ?? []
      group.push(record)
      groups.set(record.semester, group)
    })
    return [...groups.entries()].sort(([a], [b]) => semesterYear(b) - semesterYear(a) || b.localeCompare(a))
  }, [filtered])

  const summary = useMemo(() => {
    const totalClasses = filtered.reduce((sum, record) => sum + record.total_classes, 0)
    const attended = filtered.reduce((sum, record) => sum + record.attended, 0)
    const percentage = totalClasses > 0 ? (attended / totalClasses) * 100 : 0
    return {
      totalClasses,
      attended,
      percentage,
      atRisk: filtered.filter((record) => record.status !== 'OK').length,
    }
  }, [filtered])

  const statCards = [
    { label: 'Overall attendance', value: `${summary.percentage.toFixed(1)}%`, helper: 'Across sessions scheduled to date', icon: ClipboardCheck },
    { label: 'Sessions attended', value: String(summary.attended), helper: `Of ${summary.totalClasses} sessions scheduled to date`, icon: UserCheck },
    { label: 'Classes tracked', value: String(filtered.length), helper: semesterFilter === 'all' ? 'All terms' : semesterFilter, icon: CalendarCheck },
    { label: 'Below threshold', value: String(summary.atRisk), helper: 'Classes requiring follow-up', icon: AlertTriangle },
  ]

  if (loading) {
    return <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8"><div className="flex items-center gap-2 py-10 text-sm text-slate-600 dark:text-slate-400"><Spinner /> Loading attendance…</div></div>
  }

  if (role && role !== 'STUDENT') {
    return (
      <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <AcademicHeader
          title={<LocalizedText>Class Attendance</LocalizedText>}
          description="Review attendance summaries for your assigned course sections."
        />

        {classSummaries.length === 0 ? (
          <Card className="mt-5 p-10 text-center">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No classes are assigned to your account</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Assigned sections will appear here once published.</p>
          </Card>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {classSummaries.map((summary) => (
              <Card key={summary.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {summary.course_code}
                  </span>
                  <Badge variant="secondary" className="whitespace-nowrap">{summary.semester}</Badge>
                </div>
                <h3 className="mt-3 text-[15px] font-semibold leading-6 text-slate-900 dark:text-slate-100">{summary.course_name}</h3>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Enrolled</p>
                    <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">{summary.enrolled}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Avg attendance</p>
                    <p className={`mt-1 text-lg font-semibold ${percentageColor(summary.averageAttendance)}`}>{summary.averageAttendance.toFixed(1)}%</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Below threshold</p>
                    <p className="mt-1 text-lg font-semibold text-amber-600 dark:text-amber-400">{summary.atRisk}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Sessions</p>
                    <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">{summary.sessions}</p>
                  </div>
                </div>
                <div className="mt-4">
                  <Link href={`/dashboard/mark-attendance?class=${summary.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:text-emerald-900 dark:text-emerald-300">
                    Mark attendance <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>My Attendance</LocalizedText>}
        description="View attendance for every enrolled subject and scheduled class session."
      />

      {error && <Alert variant="destructive" className="mt-5"><AlertDescription>{error}</AlertDescription></Alert>}
      {qrMessage && (
        <Alert className="mt-5 border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <AlertDescription>{qrMessage}</AlertDescription>
        </Alert>
      )}

      <Card className="mt-5 mb-5 p-4 sm:p-5">
        <form onSubmit={handleQrCheckIn} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e8f1ec] text-[#17634e] dark:bg-emerald-950/60 dark:text-emerald-300">
              <QrCode className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Quick QR / Code Check-in</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enter the 6-character code shown by your lecturer to mark yourself present.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Input
              value={qrCode}
              onChange={(e) => setQrCode(e.target.value.toUpperCase())}
              placeholder="e.g. K7M9P2"
              maxLength={16}
              className="h-9 w-36 font-mono text-sm uppercase tracking-widest"
              aria-label="Attendance check-in code"
            />
            <Button type="submit" disabled={qrSubmitting || !qrCode.trim()} className="h-9 bg-[#17634e] text-white hover:bg-[#124d3d]">
              {qrSubmitting ? 'Checking in…' : 'Check In'}
            </Button>
          </div>
        </form>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {statCards.map((stat) => {
          const Icon = stat.icon
          return (
            <Card key={stat.label} className="p-3.5 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium sm:text-[13px] text-slate-600 dark:text-slate-400">{stat.label}</p>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-semibold leading-none sm:text-[1.75rem] tracking-tight text-slate-900 dark:text-slate-100">{stat.value}</p>
              <p className="mt-1.5 text-[11px] leading-4 sm:mt-2 sm:text-xs sm:leading-5 text-slate-500 dark:text-slate-400">{stat.helper}</p>
            </Card>
          )
        })}
      </div>

      <div className="mt-8 flex flex-col gap-3 border-b border-slate-200/80 pb-3 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">Course attendance</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Review your overall progress and each scheduled session.</p>
        </div>
        {records.length > 0 && (
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="semester-filter" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Term</Label>
              <Select id="semester-filter" value={semesterFilter} onChange={(event) => setSemesterFilter(event.target.value)} className="min-w-44">
                <option value="all">All terms</option>
                {semesters.map((semester) => (
                  <option key={semester} value={semester}>{semester}</option>
                ))}
              </Select>
            </div>
            <p className="pb-2 text-xs text-slate-500 dark:text-slate-400">
              Showing <span className="font-medium text-slate-700 dark:text-slate-200">{filtered.length}</span> of {records.length} {records.length === 1 ? 'course' : 'courses'}
            </p>
          </div>
        )}
      </div>

      {records.length === 0 && !error ? (
        <Card className="mt-4 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No attendance records found</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Your enrolled subjects and their scheduled sessions will appear here.</p>
        </Card>
      ) : records.length > 0 ? (
        <div className="mt-4 sm:mt-6 space-y-6">
          {grouped.map(([semester, semesterRecords]) => (
            <section key={semester}>
              <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-2 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{semester}</h2>
                  {semester === term?.name && <Badge variant="info">Current term</Badge>}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {semesterRecords.length} {semesterRecords.length === 1 ? 'course' : 'courses'}
                </p>
              </div>
              <div className="mt-4 grid gap-4">
                {semesterRecords.map((record) => <CourseAttendanceCard key={record.id} record={record} />)}
              </div>
            </section>
          ))}
        </div>
      ) : null}
    </div>
  )
}
