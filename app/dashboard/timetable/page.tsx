'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  GraduationCap,
  MapPin,
  Pencil,
} from 'lucide-react'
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
import { firstRelation, type Relationship } from '@/lib/supabase/relations'

interface ClassOption {
  id: string
  course_code: string
  course_name: string
  semester: string
}

interface ScheduleRow {
  id: string
  class_id: string
  schedule_date: string
  time_start: string
  time_end: string
  room: string | null
  classes?: Relationship<{
    course_code: string
    course_name: string
    semester: string
    lecturer: Relationship<{ user: Relationship<{ full_name: string }> }>
  }>
}

interface AcademicTerm {
  name: string
  starts_on: string
  ends_on: string
}

const emptyDraft = { class_id: '', schedule_date: '', time_start: '', time_end: '', room: '' }
const staffRoles = ['ADMIN', 'STAFF', 'HOD']
const HOUR_HEIGHT = 84
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const COURSE_TONES = [
  'border-emerald-400 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-50',
  'border-sky-400 bg-sky-50 text-sky-950 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-50',
  'border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-50',
  'border-violet-400 bg-violet-50 text-violet-950 dark:border-violet-700 dark:bg-violet-950/60 dark:text-violet-50',
  'border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-50',
  'border-teal-400 bg-teal-50 text-teal-950 dark:border-teal-700 dark:bg-teal-950/60 dark:text-teal-50',
]
const COURSE_DOTS = ['bg-emerald-500', 'bg-sky-500', 'bg-amber-500', 'bg-violet-500', 'bg-rose-500', 'bg-teal-500']

function parseIso(value: string) {
  return new Date(`${value}T00:00:00`)
}

function isoDate(date: Date) {
  return date.toLocaleDateString('en-CA')
}

function addDays(date: Date, days: number) {
  const copy = new Date(date)
  copy.setDate(copy.getDate() + days)
  return copy
}

function startOfWeek(date: Date) {
  const copy = new Date(date)
  const offset = (copy.getDay() + 6) % 7
  copy.setDate(copy.getDate() - offset)
  copy.setHours(0, 0, 0, 0)
  return copy
}

function dayIndex(value: string) {
  return (parseIso(value).getDay() + 6) % 7
}

function minutesOf(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

function formatClock(value: string) {
  return value.slice(0, 5)
}

function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest}m`
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`
}

function formatLongDate(value: string) {
  return parseIso(value).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function formatWeekRange(start: Date, dayCount: number) {
  const end = addDays(start, dayCount - 1)
  const sameMonth = start.getMonth() === end.getMonth()
  const startLabel = `${start.getDate()}${sameMonth ? '' : ` ${start.toLocaleDateString('en-GB', { month: 'short' })}`}`
  const endLabel = `${end.getDate()} ${end.toLocaleDateString('en-GB', { month: 'short' })} ${end.getFullYear()}`
  return `${startLabel} – ${endLabel}`
}

function relativeDayLabel(value: string, today: string) {
  const diff = Math.round((parseIso(value).getTime() - parseIso(today).getTime()) / 86400000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff > 1) return `In ${diff} days`
  if (diff === -1) return 'Yesterday'
  return `${Math.abs(diff)} days ago`
}

function toneFor(code: string, used: string[]) {
  const existing = used.indexOf(code)
  if (existing !== -1) return existing % COURSE_TONES.length
  used.push(code)
  return (used.length - 1) % COURSE_TONES.length
}

interface PlacedSession {
  row: ScheduleRow
  top: number
  height: number
  left: string
  width: string
  lanes: number
}

export default function TimetablePage() {
  const [role, setRole] = useState('')
  const [classes, setClasses] = useState<ClassOption[]>([])
  const [rows, setRows] = useState<ScheduleRow[]>([])
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [draft, setDraft] = useState(emptyDraft)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [weekStart, setWeekStart] = useState(() => isoDate(startOfWeek(new Date())))

  const loadData = useCallback(async () => {
    const supabase = createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      setError(authError?.message ?? 'Sign in to view your timetable.')
      setLoading(false)
      return
    }

    const { data: profile, error: profileError } = await supabase.from('users').select('role').eq('id', user.id).single()
    if (profileError || !profile) {
      setError(profileError?.message ?? 'Your user profile could not be found.')
      setLoading(false)
      return
    }
    setRole(profile.role)

    const { data: termData } = await supabase
      .from('academic_terms')
      .select('name, starts_on, ends_on')
      .eq('is_current', true)
      .maybeSingle()
    if (termData) setTerm(termData as AcademicTerm)

    let classIds: string[] = []
    let classOptions: ClassOption[] = []
    if (profile.role === 'STUDENT') {
      const { data: student, error: studentError } = await supabase.from('students').select('id').eq('user_id', user.id).single()
      if (studentError || !student) {
        setError(studentError?.message ?? 'No student profile is linked to your account.')
        setLoading(false)
        return
      }
      const { data: enrollments, error: enrollmentError } = await supabase
        .from('class_enrollments').select('class_id').eq('student_id', student.id).eq('status', 'ENROLLED')
      if (enrollmentError) {
        setError(enrollmentError.message)
        setLoading(false)
        return
      }
      classIds = (enrollments ?? []).map((enrollment) => enrollment.class_id)
    } else {
      let classQuery = supabase.from('classes').select('id, course_code, course_name, semester').order('course_code')
      if (profile.role === 'LECTURER') {
        const { data: lecturer, error: lecturerError } = await supabase.from('lecturers').select('id').eq('user_id', user.id).single()
        if (lecturerError || !lecturer) {
          setError(lecturerError?.message ?? 'No lecturer profile is linked to your account.')
          setLoading(false)
          return
        }
        classQuery = classQuery.eq('lecturer_id', lecturer.id)
      } else if (!staffRoles.includes(profile.role)) {
        setRows([])
        setLoading(false)
        return
      }
      const { data: classData, error: classError } = await classQuery
      if (classError) {
        setError(classError.message)
        setLoading(false)
        return
      }
      classOptions = (classData as ClassOption[]) ?? []
      classIds = classOptions.map((item) => item.id)
      setClasses(classOptions)
    }

    if (classIds.length === 0) {
      setRows([])
      setLoading(false)
      return
    }
    const { data, error: queryError } = await supabase
      .from('class_schedule')
      .select('id, class_id, schedule_date, time_start, time_end, room, classes(course_code, course_name, semester, lecturer:lecturers(user:users(full_name)))')
      .in('class_id', classIds)
      .order('schedule_date', { ascending: true })
      .order('time_start', { ascending: true })
    if (queryError) setError(queryError.message)
    else setRows((data as ScheduleRow[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const saveSchedule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (draft.time_end <= draft.time_start) {
      setError('The end time must be later than the start time.')
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: saveError } = await supabase.rpc('manage_class_schedule', {
      p_schedule_id: editingId,
      p_class_id: draft.class_id,
      p_schedule_date: draft.schedule_date,
      p_time_start: draft.time_start,
      p_time_end: draft.time_end,
      p_room: draft.room.trim() || null,
    })
    if (saveError) {
      setError(saveError.message)
    } else {
      setMessage(editingId ? 'Class schedule updated.' : 'Class schedule created.')
      setDraft(emptyDraft)
      setEditingId(null)
      await loadData()
    }
    setSaving(false)
  }

  const editSchedule = (row: ScheduleRow) => {
    setEditingId(row.id)
    setDraft({
      class_id: row.class_id,
      schedule_date: row.schedule_date,
      time_start: row.time_start.slice(0, 5),
      time_end: row.time_end.slice(0, 5),
      room: row.room ?? '',
    })
  }

  const canManage = staffRoles.includes(role) || role === 'LECTURER'

  const todayIso = isoDate(new Date())
  const showSaturday = rows.some((row) => dayIndex(row.schedule_date) === 5)
  const dayCount = showSaturday ? 6 : 5

  const tones = useMemo(() => {
    const used: string[] = []
    const map = new Map<string, number>()
    rows.forEach((row) => {
      const info = firstRelation(row.classes)
      const code = info?.course_code ?? 'Course'
      if (!map.has(code)) map.set(code, toneFor(code, used))
    })
    return map
  }, [rows])

  const weekDays = useMemo(() => {
    const start = parseIso(weekStart)
    return Array.from({ length: dayCount }, (_, index) => {
      const date = addDays(start, index)
      const iso = isoDate(date)
      return {
        iso,
        label: DAY_SHORT[index],
        long: DAY_NAMES[index],
        dateNumber: date.getDate(),
        month: date.toLocaleDateString('en-GB', { month: 'short' }),
        isToday: iso === todayIso,
      }
    })
  }, [weekStart, dayCount, todayIso])

  const weekRows = useMemo(
    () => rows.filter((row) => {
      const index = dayIndex(row.schedule_date)
      return index < dayCount && row.schedule_date === weekDays[index]?.iso
    }),
    [rows, weekDays, dayCount],
  )

  const axis = useMemo(() => {
    if (rows.length === 0) return { start: 8 * 60, end: 17 * 60 }
    const starts = rows.map((row) => minutesOf(row.time_start))
    const ends = rows.map((row) => minutesOf(row.time_end))
    const start = Math.max(7 * 60, Math.floor(Math.min(...starts) / 60) * 60)
    const end = Math.min(20 * 60, Math.ceil(Math.max(...ends) / 60) * 60)
    return { start, end: Math.max(end, start + 180) }
  }, [rows])

  const hours = useMemo(() => {
    const list: number[] = []
    for (let minutes = axis.start; minutes <= axis.end; minutes += 60) list.push(minutes)
    return list
  }, [axis])

  const gridHeight = ((axis.end - axis.start) / 60) * HOUR_HEIGHT

  const placedByDay = useMemo(() => {
    const map = new Map<string, PlacedSession[]>()
    weekDays.forEach((day) => {
      const sessions = weekRows
        .filter((row) => row.schedule_date === day.iso)
        .map((row) => ({ row, start: minutesOf(row.time_start), end: minutesOf(row.time_end) }))
        .sort((a, b) => a.start - b.start || a.end - b.end)

      const placed: PlacedSession[] = []
      let cluster: typeof sessions = []
      let laneEnds: number[] = []

      const flush = () => {
        if (cluster.length === 0) return
        const lanes = laneEnds.length || 1
        cluster.forEach((item, index) => {
          const lane = laneAssignments[index]
          placed.push({
            row: item.row,
            top: ((item.start - axis.start) / 60) * HOUR_HEIGHT,
            height: Math.max(46, ((item.end - item.start) / 60) * HOUR_HEIGHT - 4),
            left: `${(lane / lanes) * 100}%`,
            width: `${100 / lanes}%`,
            lanes,
          })
        })
        cluster = []
        laneEnds = []
        laneAssignments = []
      }

      let laneAssignments: number[] = []
      sessions.forEach((item) => {
        const last = cluster[cluster.length - 1]
        if (last && item.start >= Math.max(...cluster.map((entry) => entry.end))) flush()
        let lane = laneEnds.findIndex((end) => end <= item.start)
        if (lane === -1) {
          lane = laneEnds.length
          laneEnds.push(item.end)
        } else {
          laneEnds[lane] = item.end
        }
        laneAssignments.push(lane)
        cluster.push(item)
      })
      flush()
      map.set(day.iso, placed)
    })
    return map
  }, [weekDays, weekRows, axis])

  const todaySessions = rows.filter((row) => row.schedule_date === todayIso).length
  const upcoming = rows.filter((row) => row.schedule_date >= todayIso)
  const nextSession = upcoming[0] ?? null
  const contactMinutes = rows.reduce((total, row) => total + (minutesOf(row.time_end) - minutesOf(row.time_start)), 0)
  const courseCount = new Set(rows.map((row) => firstRelation(row.classes)?.course_code).filter(Boolean)).size

  const changeWeek = (delta: number) => {
    setWeekStart(isoDate(addDays(parseIso(weekStart), delta * 7)))
  }

  const statCards = [
    {
      label: 'Sessions shown',
      value: String(weekRows.length),
      helper: weekRows.length === 0 ? 'No classes this week' : 'In the week shown below',
      icon: CalendarDays,
    },
    {
      label: 'Next class',
      value: todaySessions > 0 ? 'Today' : nextSession ? relativeDayLabel(nextSession.schedule_date, todayIso) : 'None',
      helper: nextSession ? formatClock(nextSession.time_start) : 'Nothing upcoming',
      icon: Clock3,
    },
    {
      label: 'Contact hours',
      value: formatDuration(contactMinutes),
      helper: 'Scheduled teaching time',
      icon: BookOpen,
    },
    {
      label: 'Courses',
      value: String(courseCount),
      helper: term ? term.name : 'Current term',
      icon: GraduationCap,
    },
  ]

  if (loading) {
    return <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8"><div className="flex items-center gap-2 py-10 text-sm text-slate-600 dark:text-slate-400"><Spinner /> Loading timetable…</div></div>
  }

  const nextInfo = nextSession ? firstRelation(nextSession.classes) : null
  const nextLecturer = nextInfo ? firstRelation(nextInfo.lecturer)?.user : null
  const nextLecturerName = nextLecturer ? firstRelation(nextLecturer)?.full_name : null
  const nextTone = nextInfo ? (tones.get(nextInfo.course_code) ?? 0) : 0

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        eyebrow={term ? term.name : 'Current term'}
        title={<LocalizedText>Timetable</LocalizedText>}
        description={
          canManage
            ? 'Weekly view of scheduled class meetings. Rooms and times update as sessions are published.'
            : 'Your weekly class schedule, with room and lecturer for every session.'
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {statCards.map((stat) => {
          const Icon = stat.icon
          return (
            <Card key={stat.label} className="p-3 sm:p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="truncate text-[11px] font-medium text-slate-600 sm:text-xs dark:text-slate-400">{stat.label}</p>
                <span className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 sm:flex dark:bg-emerald-950/60 dark:text-emerald-300">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-0.5 truncate text-lg font-semibold leading-tight tracking-tight text-slate-900 sm:mt-1.5 sm:text-2xl dark:text-slate-100">{stat.value}</p>
              <p className="mt-0.5 truncate text-[11px] leading-4 text-slate-500 sm:mt-1 dark:text-slate-400">{stat.helper}</p>
            </Card>
          )
        })}
      </div>

      {error && <Alert variant="destructive" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40"><AlertDescription>{error}</AlertDescription></Alert>}
      {message && <Alert variant="success" className="mt-5 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/40"><AlertDescription>{message}</AlertDescription></Alert>}

      {nextSession ? (
        <Card className="mt-4 overflow-hidden p-0 sm:mt-5">
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex min-w-0 items-start gap-3">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${COURSE_TONES[nextTone]}`}>
                <Clock3 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-emerald-800 dark:text-emerald-300">Next class</p>
                <p className="mt-0.5 truncate text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                  {nextInfo?.course_code} · {nextInfo?.course_name}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {formatLongDate(nextSession.schedule_date)} · {formatClock(nextSession.time_start)}–{formatClock(nextSession.time_end)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{nextSession.room || 'Room to be confirmed'}</span>
                  {nextLecturerName && <><span aria-hidden="true">·</span><span className="inline-flex items-center gap-1"><GraduationCap className="h-3.5 w-3.5" />{nextLecturerName}</span></>}
                </p>
              </div>
            </div>
            <Badge variant={nextSession.schedule_date === todayIso ? 'info' : 'default'} className="shrink-0 self-start sm:self-center">
              {relativeDayLabel(nextSession.schedule_date, todayIso)}
            </Badge>
          </div>
        </Card>
      ) : (
        <Card className="mt-3 flex items-center gap-2.5 p-3 sm:mt-5 sm:block sm:p-5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 sm:hidden dark:bg-slate-800 dark:text-slate-400">
            <CalendarDays className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-slate-900 dark:text-slate-100">No upcoming classes</p>
            <p className="mt-0.5 text-[11px] leading-4 text-slate-500 sm:text-xs dark:text-slate-400">
              {term ? `Nothing scheduled from today until the end of ${term.name}.` : 'Nothing scheduled from today onward.'}
            </p>
          </div>
        </Card>
      )}

      <Card className="mt-4 overflow-hidden p-0 sm:mt-5">
        <div className="flex flex-col gap-3 border-b border-slate-200/80 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Week of {formatWeekRange(parseIso(weekStart), dayCount)}</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {weekRows.length === 0 ? 'No classes this week' : `${weekRows.length} ${weekRows.length === 1 ? 'session' : 'sessions'} this week`}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button type="button" variant="outline" size="icon" onClick={() => changeWeek(-1)} aria-label="Previous week">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setWeekStart(isoDate(startOfWeek(new Date())))}>
              This week
            </Button>
            <Button type="button" variant="outline" size="icon" onClick={() => changeWeek(1)} aria-label="Next week">
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Desktop weekly grid */}
        <div className="hidden lg:block">
          <div className="flex border-b border-slate-200/80 dark:border-slate-800">
            <div className="w-14 shrink-0 border-r border-slate-200/80 dark:border-slate-800" />
            <div className="grid flex-1" style={{ gridTemplateColumns: `repeat(${dayCount}, minmax(0, 1fr))` }}>
              {weekDays.map((day) => (
                <div
                  key={day.iso}
                  className={`border-r border-slate-200/80 px-2 py-2 text-center last:border-r-0 dark:border-slate-800 ${day.isToday ? 'bg-emerald-50/70 dark:bg-emerald-950/30' : ''}`}
                >
                  <p className={`text-[11px] font-semibold uppercase tracking-wide ${day.isToday ? 'text-emerald-800 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}`}>{day.label}</p>
                  <p className={`mt-0.5 text-[13px] font-semibold ${day.isToday ? 'text-emerald-900 dark:text-emerald-200' : 'text-slate-800 dark:text-slate-200'}`}>{day.dateNumber} {day.month}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex">
            <div className="w-14 shrink-0 border-r border-slate-200/80 dark:border-slate-800">
              <div className="relative" style={{ height: gridHeight }}>
                {hours.map((minutes) => (
                  <span
                    key={minutes}
                    className="absolute right-2 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400"
                    style={{ top: ((minutes - axis.start) / 60) * HOUR_HEIGHT + 2 }}
                  >
                    {String(Math.floor(minutes / 60)).padStart(2, '0')}:00
                  </span>
                ))}
              </div>
            </div>
            <div className="relative flex-1" style={{ height: gridHeight }}>
              {hours.map((minutes, index) => (
                <div
                  key={minutes}
                  className={`pointer-events-none absolute inset-x-0 border-t ${index === 0 ? 'border-transparent' : 'border-slate-100 dark:border-slate-800/70'}`}
                  style={{ top: ((minutes - axis.start) / 60) * HOUR_HEIGHT }}
                />
              ))}
              {weekDays.map((day, index) => (
                <div
                  key={day.iso}
                  className={`absolute inset-y-0 border-l border-slate-100 dark:border-slate-800/70 ${index === 0 ? 'border-l-0' : ''} ${day.isToday ? 'bg-emerald-50/40 dark:bg-emerald-950/20' : ''}`}
                  style={{ left: `${(index / dayCount) * 100}%`, width: `${100 / dayCount}%` }}
                >
                  {(placedByDay.get(day.iso) ?? []).map((placed) => {
                    const info = firstRelation(placed.row.classes)
                    const tone = info ? tones.get(info.course_code) ?? 0 : 0
                    return (
                      <div
                        key={placed.row.id}
                        className={`absolute overflow-hidden rounded-md border-l-[3px] py-1 text-[11px] shadow-sm ${placed.lanes > 1 ? 'pl-1.5 pr-1' : 'pl-2.5 pr-1.5'} ${COURSE_TONES[tone]}`}
                        style={{ top: placed.top + 2, height: placed.height, left: `calc(${placed.left} + 2px)`, width: `calc(${placed.width} - 4px)` }}
                        title={`${info?.course_code ?? 'Class'} · ${formatClock(placed.row.time_start)}–${formatClock(placed.row.time_end)} · ${placed.row.room || 'Room TBA'}`}
                      >
                        <p className="truncate font-semibold leading-tight">{info?.course_code ?? 'Class'}</p>
                        {placed.lanes === 1 && placed.height >= 84 && info?.course_name && (
                          <p className="truncate leading-tight opacity-80">{info.course_name}</p>
                        )}
                        <p className="mt-0.5 whitespace-nowrap text-[10.5px] leading-tight opacity-80">
                          {placed.lanes > 1
                            ? formatClock(placed.row.time_start)
                            : `${formatClock(placed.row.time_start)}–${formatClock(placed.row.time_end)}`}
                        </p>
                        {placed.lanes === 1 && (
                          <p className="whitespace-nowrap text-[10.5px] leading-tight opacity-80">{placed.row.room || 'Room TBA'}</p>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
              {weekRows.length === 0 && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4">
                  <div className="rounded-xl border border-dashed border-slate-300 bg-white/90 px-5 py-3 text-center dark:border-slate-700 dark:bg-slate-900/90">
                    <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300">No classes scheduled this week</p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Use the arrows to check another week.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile and tablet agenda */}
        <div className="lg:hidden">
          {weekRows.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">No classes scheduled this week</p>
              <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">Use the arrows to check another week.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
              {weekDays.map((day) => {
                const sessions = weekRows
                  .filter((row) => row.schedule_date === day.iso)
                  .sort((a, b) => minutesOf(a.time_start) - minutesOf(b.time_start))
                if (sessions.length === 0) return null
                return (
                  <div key={day.iso} className={`p-3.5 ${day.isToday ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : ''}`}>
                    <div className="flex items-center gap-2">
                      <p className={`text-[13px] font-semibold ${day.isToday ? 'text-emerald-900 dark:text-emerald-200' : 'text-slate-900 dark:text-slate-100'}`}>
                        {day.isToday ? 'Today' : day.long}, {day.dateNumber} {day.month}
                      </p>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {sessions.length} {sessions.length === 1 ? 'class' : 'classes'}
                      </span>
                    </div>
                    <div className="mt-2 space-y-2">
                      {sessions.map((row) => {
                        const info = firstRelation(row.classes)
                        const tone = info ? tones.get(info.course_code) ?? 0 : 0
                        const lecturer = firstRelation(firstRelation(info?.lecturer)?.user)?.full_name
                        const duration = minutesOf(row.time_end) - minutesOf(row.time_start)
                        return (
                          <div key={row.id} className={`flex items-start justify-between gap-3 rounded-lg border-l-[3px] px-3 py-2.5 ${COURSE_TONES[tone]}`}>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="min-w-0 text-[13px] font-semibold leading-snug">{info?.course_code} · {info?.course_name}</p>
                                {nextSession?.id === row.id && <Badge variant="info" className="shrink-0">Next</Badge>}
                              </div>
                              <p className="mt-1 flex items-center gap-1 text-[12px] font-medium opacity-90">
                                <Clock3 className="h-3.5 w-3.5 shrink-0 opacity-70" />
                                {formatClock(row.time_start)}–{formatClock(row.time_end)}
                                <span className="opacity-70">· {formatDuration(duration)}</span>
                              </p>
                              <p className="mt-0.5 flex items-center gap-1 text-[11px] opacity-80">
                                <MapPin className="h-3.5 w-3.5 shrink-0 opacity-70" />
                                <span className="truncate">{row.room || 'Room TBA'}</span>
                              </p>
                              {lecturer && (
                                <p className="mt-0.5 flex items-center gap-1 text-[11px] opacity-80">
                                  <GraduationCap className="h-3.5 w-3.5 shrink-0 opacity-70" />
                                  <span className="truncate">{lecturer}</span>
                                </p>
                              )}
                            </div>
                            {canManage && (
                              <Button type="button" variant="outline" size="sm" onClick={() => editSchedule(row)} aria-label={`Edit schedule for ${info?.course_code ?? 'class'}`}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </Card>

      {rows.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 px-1">
          {[...tones.entries()].map(([code, tone]) => (
            <span key={code} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400">
              <span className={`h-2 w-2 rounded-full ${COURSE_DOTS[tone]}`} />
              {code}
            </span>
          ))}
        </div>
      )}

      {canManage && (
        <Card className="mt-5 scroll-mt-20 p-5" >
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CalendarDays className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{editingId ? 'Edit class session' : 'Add class session'}</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Publish one dated meeting for a course section. Students see it on their timetable at once.</p>
            </div>
          </div>
          <form onSubmit={saveSchedule} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <Label htmlFor="schedule-class" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Class</Label>
              <Select id="schedule-class" required value={draft.class_id} onChange={(event) => setDraft({ ...draft, class_id: event.target.value })}>
                <option value="">Select a class</option>
                {classes.map((item) => <option key={item.id} value={item.id}>{item.course_code} · {item.course_name}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="schedule-date" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Date</Label>
              <Input id="schedule-date" required type="date" value={draft.schedule_date} onChange={(event) => setDraft({ ...draft, schedule_date: event.target.value })} />
            </div>
            <div>
              <Label htmlFor="schedule-start" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Start time</Label>
              <Input id="schedule-start" required type="time" value={draft.time_start} onChange={(event) => setDraft({ ...draft, time_start: event.target.value })} />
            </div>
            <div>
              <Label htmlFor="schedule-end" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">End time</Label>
              <Input id="schedule-end" required type="time" value={draft.time_end} onChange={(event) => setDraft({ ...draft, time_end: event.target.value })} />
            </div>
            <div>
              <Label htmlFor="schedule-room" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Room</Label>
              <Input id="schedule-room" maxLength={80} value={draft.room} onChange={(event) => setDraft({ ...draft, room: event.target.value })} placeholder="e.g. B-204" />
            </div>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-6">
              <Button type="submit" disabled={saving || classes.length === 0} className="bg-emerald-800 text-white hover:bg-emerald-900">{saving ? 'Saving…' : editingId ? 'Save changes' : 'Add session'}</Button>
              {editingId && <Button type="button" variant="outline" onClick={() => { setEditingId(null); setDraft(emptyDraft) }}>Cancel</Button>}
            </div>
          </form>
        </Card>
      )}

      {canManage && weekRows.length > 0 && (
        <div className="mt-4">
          <h3 className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">Sessions this week</h3>
          <div className="mt-2 overflow-hidden rounded-lg border border-slate-200/80 dark:border-slate-800">
            {weekRows.map((row) => {
              const info = firstRelation(row.classes)
              return (
                <div key={row.id} className="flex flex-col gap-2 border-b border-slate-200/80 px-3 py-2 last:border-b-0 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-slate-900 dark:text-slate-100">{info?.course_code} · {info?.course_name}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{formatLongDate(row.schedule_date)} · {formatClock(row.time_start)}–{formatClock(row.time_end)} · {row.room || 'Room TBA'}</p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => editSchedule(row)}>
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
