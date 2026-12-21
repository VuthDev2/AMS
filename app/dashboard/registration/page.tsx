'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Spinner } from '@/components/ui/spinner'
import { AcademicHeader } from '@/components/ui/academic-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { BookOpen, CheckCircle2, ClipboardList, Clock, Sparkles } from 'lucide-react'

interface ClassOption {
  id: string
  course_code: string
  course_name: string
  semester: string
  capacity: number
  credits: number
}

interface Schedule {
  class_id: string
  schedule_date: string
  time_start: string
  time_end: string
}

interface AcademicTerm {
  name: string
  starts_on: string
  ends_on: string
}

function formatTermDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  return `${date.getDate()} ${date.toLocaleDateString('en-US', { month: 'short' })} ${date.getFullYear()}`
}

export default function RegistrationPage() {
  const [role, setRole] = useState('')
  const [studentId, setStudentId] = useState('')
  const [classes, setClasses] = useState<ClassOption[]>([])
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set())
  const [completedCodes, setCompletedCodes] = useState<Set<string>>(new Set())
  const [schedules, setSchedules] = useState<Schedule[]>([])
  const [prereqs, setPrereqs] = useState<Record<string, string[]>>({})
  const [activePeriod, setActivePeriod] = useState(false)
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setError('Sign in to register for courses.'); setLoading(false); return }
      const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
      if (!profile) { setLoading(false); return }
      setRole(profile.role)
      if (profile.role !== 'STUDENT') { setLoading(false); return }

      const { data: termData } = await supabase
        .from('academic_terms')
        .select('name, starts_on, ends_on')
        .eq('is_current', true)
        .maybeSingle()
      if (termData) setTerm(termData as AcademicTerm)

      const { data: student } = await supabase.from('students').select('id').eq('user_id', user.id).single()
      if (!student) { setLoading(false); return }
      setStudentId(student.id)

      const { data: periodData, error: periodError } = await supabase
        .from('registration_periods')
        .select('start_at, end_at')
        .eq('is_active', true)
        .limit(1)
      if (periodError) setError(periodError.message)
      const now = Date.now()
      setActivePeriod((periodData ?? []).some((period) =>
        new Date(period.start_at).getTime() <= now && now < new Date(period.end_at).getTime()
      ))

      const { data: classData } = await supabase.from('classes').select('id, course_code, course_name, semester, capacity, credits').order('semester', { ascending: false })
      setClasses((classData as ClassOption[]) ?? [])

      const { data: enrollmentData } = await supabase.from('class_enrollments').select('class_id').eq('student_id', student.id).eq('status', 'ENROLLED')
      setEnrolledIds(new Set((enrollmentData ?? []).map((e: any) => e.class_id)))

      const { data: gradeData } = await supabase.from('course_grades').select('score, max_score, course:classes(course_code)').eq('student_id', student.id)
      const completed = new Set<string>()
      for (const g of gradeData ?? []) {
        const pct = Number(g.max_score) > 0 ? (Number(g.score) / Number(g.max_score)) * 100 : 0
        if (pct >= 60) completed.add((g as any).course?.course_code)
      }
      setCompletedCodes(completed)

      const { data: scheduleData } = await supabase.from('class_schedule').select('class_id, schedule_date, time_start, time_end')
      setSchedules((scheduleData as Schedule[]) ?? [])

      const { data: prereqData } = await supabase.from('course_prerequisites').select('course_code, prerequisite_code')
      const map: Record<string, string[]> = {}
      for (const p of prereqData ?? []) {
        if (!map[p.course_code]) map[p.course_code] = []
        map[p.course_code].push(p.prerequisite_code)
      }
      setPrereqs(map)
      setLoading(false)
    }
    void load()
  }, [])

  const checkPrereqs = (courseCode: string) => {
    const required = prereqs[courseCode] ?? []
    return required.every((code) => completedCodes.has(code))
  }

  const hasClash = (classId: string) => {
    const newSchedules = schedules.filter((s) => s.class_id === classId)
    for (const enrolledId of enrolledIds) {
      const enrolledSchedules = schedules.filter((s) => s.class_id === enrolledId)
      for (const ns of newSchedules) {
        for (const es of enrolledSchedules) {
          if (ns.schedule_date === es.schedule_date && ns.time_start < es.time_end && es.time_start < ns.time_end) return true
        }
      }
    }
    return false
  }

  const register = async (cls: ClassOption) => {
    setBusyId(cls.id)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setBusyId(null); return }
    const { data: student } = await supabase.from('students').select('id').eq('user_id', user.id).single()
    if (!student) { setBusyId(null); return }

    if (!activePeriod) { setError('Registration is not currently open.'); setBusyId(null); return }
    if (enrolledIds.has(cls.id)) { setMessage('Already enrolled.'); setBusyId(null); return }
    if (!checkPrereqs(cls.course_code)) { setError(`Prerequisites not met for ${cls.course_code}.`); setBusyId(null); return }
    if (hasClash(cls.id)) { setError(`Schedule clash detected for ${cls.course_code}.`); setBusyId(null); return }

    const { data: enrollments } = await supabase.from('class_enrollments').select('id').eq('class_id', cls.id).eq('status', 'ENROLLED')
    const full = (enrollments ?? []).length >= cls.capacity
    if (full) {
      const { error: waitError } = await supabase.from('course_waitlist').insert({ class_id: cls.id, student_id: student.id })
      if (waitError) setError(waitError.message)
      else setMessage('Class is full. Added to waitlist.')
      setBusyId(null)
      return
    }

    const { error: insertError } = await supabase.from('class_enrollments').insert({ class_id: cls.id, student_id: student.id })
    if (insertError) setError(insertError.message)
    else {
      setEnrolledIds(new Set([...enrolledIds, cls.id]))
      setMessage(`Registered for ${cls.course_code}.`)
    }
    setBusyId(null)
  }

  const selectedCredits = classes
    .filter((cls) => enrolledIds.has(cls.id))
    .reduce((sum, cls) => sum + Number(cls.credits), 0)

  const recommendedCourses = classes
    .filter((cls) => !enrolledIds.has(cls.id) && !completedCodes.has(cls.course_code) && checkPrereqs(cls.course_code) && !hasClash(cls.id))
    .slice(0, 4)

  const statCards = [
    { label: 'Available sections', value: classes.length, helper: 'Open course offerings', icon: BookOpen },
    { label: 'Registered', value: enrolledIds.size, helper: `${selectedCredits} credits this term`, icon: CheckCircle2 },
    { label: 'Requiring action', value: classes.filter((cls) => !enrolledIds.has(cls.id) && (!checkPrereqs(cls.course_code) || hasClash(cls.id))).length, helper: 'Prerequisite or timetable issues', icon: ClipboardList },
    { label: 'Registration', value: activePeriod ? 'Open' : 'Closed', helper: activePeriod ? 'You may add courses' : 'Awaiting the next window', icon: Clock },
  ]

  if (loading) return <div className="w-full px-4 py-5 text-gray-600 sm:p-8 dark:text-slate-400"><Spinner className="mr-2 inline-block align-middle" /> Loading registration…</div>
  if (role !== 'STUDENT') return <div className="w-full px-4 py-5 sm:p-6"><Card className="p-8 text-center text-gray-700 dark:text-slate-200">Registration is available to students.</Card></div>

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Course Registration</LocalizedText>}
        description={`Registration is currently ${activePeriod ? 'open' : 'closed'} for your programme.`}
      />

      {error && <Alert variant="destructive" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertDescription>{error}</AlertDescription></Alert>}
      {message && <Alert variant="success" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800"><AlertDescription>{message}</AlertDescription></Alert>}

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
              <p className="mt-3 truncate text-2xl font-semibold leading-none sm:text-[1.75rem] tracking-tight text-slate-900 dark:text-slate-100">{stat.value}</p>
              <p className="mt-1.5 text-[11px] leading-4 sm:mt-2 sm:text-xs sm:leading-5 text-slate-500 dark:text-slate-400">{stat.helper}</p>
            </Card>
          )
        })}
      </div>

      {recommendedCourses.length > 0 && (
        <Card className="mt-5 border-emerald-200/80 bg-emerald-50/40 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#17634e] dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Smart Course Advisor</h2>
            <Badge variant="success" className="text-[10px]">Recommended</Badge>
          </div>
          <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">
            Suggested next courses with all prerequisites satisfied and zero timetable conflicts.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recommendedCourses.map((cls) => (
              <div key={cls.id} className="flex flex-col justify-between rounded-xl border border-[#e1e8e3] bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <span className="font-mono text-xs font-bold text-[#17634e] dark:text-emerald-400">{cls.course_code}</span>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{cls.course_name}</p>
                  <p className="mt-1 text-[11px] text-slate-500">{cls.credits} credits · Prerequisites met · Clash-free</p>
                </div>
                <Button
                  size="sm"
                  disabled={busyId === cls.id || !activePeriod}
                  onClick={() => void register(cls)}
                  className="mt-3 h-8 w-full bg-[#17634e] text-xs text-white hover:bg-[#124d3d]"
                >
                  {busyId === cls.id ? 'Registering…' : 'Quick Register'}
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="mt-4 sm:mt-6 mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Course offerings</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{classes.length} sections in the current catalogue</p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {classes.map((cls) => {
          const enrolled = enrolledIds.has(cls.id)
          const prereqOk = checkPrereqs(cls.course_code)
          const clash = hasClash(cls.id)
          return (
            <Card key={cls.id} className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
              <div className="flex min-w-0 items-start gap-3">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${enrolled ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}`}>
                  <BookOpen className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{cls.course_code} · {cls.course_name}</p>
                    {enrolled && <Badge variant="success">Enrolled</Badge>}
                    {!prereqOk && <Badge variant="destructive">Prerequisites</Badge>}
                    {clash && <Badge variant="warning">Clash</Badge>}
                  </div>
                  <p className="mt-0.5 text-[13px] text-slate-500 dark:text-slate-400">{cls.semester} · {cls.credits} credits · {cls.capacity} seats</p>
                  {!prereqOk && <p className="mt-1 text-xs text-red-600 dark:text-red-400">Complete the prerequisite courses before registering.</p>}
                  {clash && <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">This section conflicts with your current timetable.</p>}
                </div>
              </div>
              <Button disabled={busyId === cls.id || enrolled || !prereqOk || clash || !activePeriod} onClick={() => void register(cls)} className="shrink-0 bg-green-700 text-white hover:bg-green-800">
                {busyId === cls.id ? 'Processing…' : enrolled ? 'Enrolled' : 'Register'}
              </Button>
            </Card>
          )
        })}
        {classes.length === 0 && <EmptyState title="No courses available." />}
      </div>
    </div>
  )
}
