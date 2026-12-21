'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  DoorOpen,
  FileSpreadsheet,
  Pencil,
  Plus,
  Users,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { LocalizedText } from '@/components/providers/app-preferences'
import { firstRelation, type Relationship } from '@/lib/supabase/relations'

type ExamType = 'MIDTERM' | 'FINAL' | 'QUIZ' | 'MAKEUP'
type ExamStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED'
type EligibilityStatus = 'ELIGIBLE' | 'HOLD' | 'EXEMPT'
type AttendanceStatus = 'PENDING' | 'PRESENT' | 'ABSENT' | 'EXCUSED'

interface ClassOption {
  id: string
  course_code: string
  course_name: string
  semester: string
}

interface ExamSessionRow {
  id: string
  class_id: string
  exam_type: ExamType
  title: string
  exam_date: string
  time_start: string
  time_end: string
  room: string
  capacity: number
  proctor_name: string | null
  instructions: string | null
  status: ExamStatus
  classes?: Relationship<{
    course_code: string
    course_name: string
    semester: string
    lecturer: Relationship<{ user: Relationship<{ full_name: string }> }>
  }>
}

interface ExamRegistrationRow {
  id: string
  exam_id: string
  student_id: string
  seat_number: string | null
  eligibility_status: EligibilityStatus
  registration_status: 'REGISTERED' | 'CANCELLED'
  attendance_status: AttendanceStatus
  remarks: string | null
  students?: Relationship<{
    student_id_number: string | null
    users?: Relationship<{ full_name: string; email?: string | null }>
  }>
}

const STAFF_ROLES = ['ADMIN', 'STAFF', 'HOD']
const EXAM_TYPES: ExamType[] = ['MIDTERM', 'FINAL', 'QUIZ', 'MAKEUP']

const emptyDraft = {
  class_id: '',
  exam_type: 'FINAL' as ExamType,
  title: '',
  exam_date: '',
  time_start: '09:00',
  time_end: '11:00',
  room: '',
  capacity: '40',
  proctor_name: '',
  instructions: '',
}

function statusBadgeVariant(status: ExamStatus) {
  if (status === 'COMPLETED') return 'success'
  if (status === 'CANCELLED') return 'destructive'
  return 'default'
}

function eligibilityBadgeVariant(status: EligibilityStatus) {
  if (status === 'ELIGIBLE') return 'success'
  if (status === 'HOLD') return 'destructive'
  return 'secondary'
}

function attendanceBadgeVariant(status: AttendanceStatus) {
  if (status === 'PRESENT') return 'success'
  if (status === 'ABSENT') return 'destructive'
  if (status === 'EXCUSED') return 'warning'
  return 'secondary'
}

function formatTime(value: string) {
  return value ? value.slice(0, 5) : '—'
}

export default function ExamsPage() {
  const [role, setRole] = useState('')
  const [userId, setUserId] = useState('')
  const [classes, setClasses] = useState<ClassOption[]>([])
  const [exams, setExams] = useState<ExamSessionRow[]>([])
  const [registrations, setRegistrations] = useState<ExamRegistrationRow[]>([])
  const [selectedExamId, setSelectedExamId] = useState<string>('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState(emptyDraft)
  const [filterType, setFilterType] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const canManage = STAFF_ROLES.includes(role)
  const canMarkAttendance = STAFF_ROLES.includes(role) || role === 'LECTURER'

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setLoading(false)
      return
    }
    setUserId(user.id)

    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
    const userRole = profile?.role || ''
    setRole(userRole)

    const [examsRes, classesRes, regsRes] = await Promise.all([
      supabase
        .from('exam_sessions')
        .select('id, class_id, exam_type, title, exam_date, time_start, time_end, room, capacity, proctor_name, instructions, status, classes(course_code, course_name, semester, lecturer:lecturers(user:users(full_name)))')
        .order('exam_date', { ascending: true })
        .order('time_start', { ascending: true }),
      STAFF_ROLES.includes(userRole)
        ? supabase.from('classes').select('id, course_code, course_name, semester').order('course_code')
        : Promise.resolve({ data: [] as ClassOption[], error: null }),
      supabase
        .from('exam_registrations')
        .select('id, exam_id, student_id, seat_number, eligibility_status, registration_status, attendance_status, remarks, students(student_id_number, users(full_name, email))')
        .order('seat_number', { ascending: true }),
    ])

    if (examsRes.error) {
      setError(`Could not load exam sessions (${examsRes.error.message}). Make sure migration 0027_examination_management.sql has been applied.`)
    } else {
      const loadedExams = (examsRes.data || []) as ExamSessionRow[]
      setExams(loadedExams)
      setSelectedExamId((prev) => (prev && loadedExams.some((e) => e.id === prev) ? prev : loadedExams[0]?.id || ''))
    }

    if (classesRes.data) {
      setClasses(classesRes.data as ClassOption[])
    }
    if (regsRes.data) {
      setRegistrations(regsRes.data as ExamRegistrationRow[])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const roomConflict = useMemo(() => {
    if (!draft.exam_date || !draft.time_start || !draft.time_end || !draft.room.trim()) return null
    const targetRoom = draft.room.trim().toLowerCase()
    return exams.find((exam) => {
      if (exam.id === editingId || exam.status === 'CANCELLED') return false
      if (exam.exam_date !== draft.exam_date) return false
      if (exam.room.trim().toLowerCase() !== targetRoom) return false
      const start = formatTime(exam.time_start)
      const end = formatTime(exam.time_end)
      return draft.time_start < end && draft.time_end > start
    }) || null
  }, [draft.exam_date, draft.room, draft.time_end, draft.time_start, editingId, exams])

  const handleSaveExam = async (event: FormEvent) => {
    event.preventDefault()
    if (!canManage) return
    setError('')
    setMessage('')

    if (!draft.class_id || !draft.title.trim() || !draft.exam_date || !draft.room.trim()) {
      setError('Course section, exam title, date, and room are required.')
      return
    }
    if (draft.time_end <= draft.time_start) {
      setError('End time must be after start time.')
      return
    }
    if (roomConflict) {
      setError(`Room ${draft.room} is already booked on ${draft.exam_date} (${formatTime(roomConflict.time_start)}–${formatTime(roomConflict.time_end)}) for "${roomConflict.title}".`)
      return
    }

    setSaving(true)
    const supabase = createClient()
    const payload = {
      class_id: draft.class_id,
      exam_type: draft.exam_type,
      title: draft.title.trim(),
      exam_date: draft.exam_date,
      time_start: draft.time_start,
      time_end: draft.time_end,
      room: draft.room.trim(),
      capacity: Math.max(1, Number(draft.capacity) || 40),
      proctor_name: draft.proctor_name.trim() || null,
      instructions: draft.instructions.trim() || null,
      created_by: userId || null,
    }

    if (editingId) {
      const { error: updateError } = await supabase.from('exam_sessions').update(payload).eq('id', editingId)
      if (updateError) setError(updateError.message)
      else {
        setMessage('Exam session updated.')
        setEditingId(null)
        setDraft(emptyDraft)
        await loadData()
      }
    } else {
      const { data: inserted, error: insertError } = await supabase.from('exam_sessions').insert(payload).select('id').single()
      if (insertError) setError(insertError.message)
      else {
        setMessage('Exam session scheduled.')
        setDraft(emptyDraft)
        await loadData()
        if (inserted?.id) setSelectedExamId(inserted.id)
      }
    }
    setSaving(false)
  }

  const startEdit = (exam: ExamSessionRow) => {
    setEditingId(exam.id)
    setDraft({
      class_id: exam.class_id,
      exam_type: exam.exam_type,
      title: exam.title,
      exam_date: exam.exam_date,
      time_start: formatTime(exam.time_start),
      time_end: formatTime(exam.time_end),
      room: exam.room,
      capacity: String(exam.capacity),
      proctor_name: exam.proctor_name || '',
      instructions: exam.instructions || '',
    })
  }

  const updateExamStatus = async (examId: string, status: ExamStatus) => {
    if (!canManage) return
    setError('')
    setMessage('')
    const supabase = createClient()
    const { error: statusError } = await supabase.from('exam_sessions').update({ status }).eq('id', examId)
    if (statusError) setError(statusError.message)
    else {
      setMessage(`Exam marked as ${status.toLowerCase()}.`)
      await loadData()
    }
  }

  const syncEnrolledStudents = async (exam: ExamSessionRow) => {
    if (!canManage) return
    setSyncing(true)
    setError('')
    setMessage('')
    const supabase = createClient()

    const { data: enrolled, error: enrollError } = await supabase
      .from('class_enrollments')
      .select('student_id')
      .eq('class_id', exam.class_id)
      .eq('status', 'ENROLLED')

    if (enrollError) {
      setError(enrollError.message)
      setSyncing(false)
      return
    }

    const existingForExam = registrations.filter((r) => r.exam_id === exam.id)
    const existingIds = new Set(existingForExam.map((r) => r.student_id))
    const missing = (enrolled || []).filter((row: { student_id: string }) => !existingIds.has(row.student_id))

    if (missing.length === 0) {
      setMessage('All active enrolled students are already assigned to this exam.')
      setSyncing(false)
      return
    }

    const startIndex = existingForExam.length + 1
    const availableSeats = Math.max(0, exam.capacity - existingForExam.length)
    const toInsert = missing.slice(0, availableSeats).map((row: { student_id: string }, idx: number) => ({
      exam_id: exam.id,
      student_id: row.student_id,
      seat_number: `S-${String(startIndex + idx).padStart(2, '0')}`,
      eligibility_status: 'ELIGIBLE' as EligibilityStatus,
      registration_status: 'REGISTERED' as const,
      attendance_status: 'PENDING' as AttendanceStatus,
    }))

    if (toInsert.length === 0) {
      setError(`Room capacity (${exam.capacity}) reached. Increase capacity to assign more seats.`)
      setSyncing(false)
      return
    }

    const { error: insertError } = await supabase.from('exam_registrations').insert(toInsert)
    if (insertError) setError(insertError.message)
    else {
      setMessage(`Assigned ${toInsert.length} student(s) with automatic seat numbers.`)
      await loadData()
    }
    setSyncing(false)
  }

  const updateRegistrationField = async (
    regId: string,
    patch: Partial<Pick<ExamRegistrationRow, 'eligibility_status' | 'attendance_status' | 'seat_number'>>,
  ) => {
    setError('')
    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('exam_registrations')
      .update({ ...patch, marked_by: userId || null })
      .eq('id', regId)
    if (updateError) setError(updateError.message)
    else {
      setRegistrations((prev) => prev.map((r) => (r.id === regId ? { ...r, ...patch } : r)))
    }
  }

  const filteredExams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return exams.filter((exam) => {
      if (filterType !== 'ALL' && exam.exam_type !== filterType) return false
      if (!q) return true
      const cls = firstRelation(exam.classes)
      return (
        exam.title.toLowerCase().includes(q) ||
        exam.room.toLowerCase().includes(q) ||
        (cls?.course_code || '').toLowerCase().includes(q) ||
        (cls?.course_name || '').toLowerCase().includes(q)
      )
    })
  }, [exams, filterType, searchQuery])

  const selectedExam = exams.find((e) => e.id === selectedExamId) || null
  const selectedRoster = useMemo(
    () => registrations.filter((r) => r.exam_id === selectedExamId),
    [registrations, selectedExamId],
  )

  const summaryStats = useMemo(() => {
    const scheduled = exams.filter((e) => e.status === 'SCHEDULED').length
    const completed = exams.filter((e) => e.status === 'COMPLETED').length
    const totalSeats = registrations.length
    const pendingAttendance = registrations.filter((r) => r.attendance_status === 'PENDING').length
    return [
      { label: 'Scheduled Exams', value: String(scheduled), helper: 'Active exam sessions', icon: CalendarClock },
      { label: 'Completed Exams', value: String(completed), helper: 'Recorded sessions', icon: CheckCircle2 },
      { label: 'Assigned Seats', value: String(totalSeats), helper: 'Registered exam seats', icon: DoorOpen },
      { label: 'Pending Attendance', value: String(pendingAttendance), helper: 'Awaiting check-in', icon: ClipboardCheck },
    ]
  }, [exams, registrations])

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 p-4 sm:p-6 lg:p-8">
      <AcademicHeader
        eyebrow="Examination Office"
        title={<LocalizedText>Examination Management</LocalizedText>}
        description="Plan exam schedules, allocate rooms and seats, verify student eligibility, and record exam attendance."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {summaryStats.map((stat) => {
          const Icon = stat.icon
          return (
            <Card key={stat.label} className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
                <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">{stat.value}</p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{stat.helper}</p>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e8f1ec] text-[#17634e] dark:bg-emerald-950/60 dark:text-emerald-300">
                <Icon className="h-5 w-5" />
              </span>
            </Card>
          )
        })}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}

      {canManage && (
        <Card className="p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit Exam Session' : 'Schedule New Exam'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatic room and time conflict checks prevent double-booking.
              </p>
            </div>
            {editingId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingId(null)
                  setDraft(emptyDraft)
                }}
              >
                Cancel Edit
              </Button>
            )}
          </div>

          <form onSubmit={handleSaveExam} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label htmlFor="exam-class">Course Section</Label>
              <Select
                id="exam-class"
                value={draft.class_id}
                onChange={(e) => {
                  const cls = classes.find((c) => c.id === e.target.value)
                  setDraft((prev) => ({
                    ...prev,
                    class_id: e.target.value,
                    title: prev.title || (cls ? `${cls.course_code} ${prev.exam_type} Exam` : ''),
                  }))
                }}
                className="mt-1.5"
                required
              >
                <option value="">Select course section</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.course_code} · {cls.course_name} ({cls.semester})
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="exam-type">Exam Type</Label>
              <Select
                id="exam-type"
                value={draft.exam_type}
                onChange={(e) => setDraft((prev) => ({ ...prev, exam_type: e.target.value as ExamType }))}
                className="mt-1.5"
              >
                {EXAM_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="exam-title">Exam Title</Label>
              <Input
                id="exam-title"
                value={draft.title}
                onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="e.g. CS201 Final Examination"
                className="mt-1.5"
                required
              />
            </div>

            <div>
              <Label htmlFor="exam-date">Exam Date</Label>
              <Input
                id="exam-date"
                type="date"
                value={draft.exam_date}
                onChange={(e) => setDraft((prev) => ({ ...prev, exam_date: e.target.value }))}
                className="mt-1.5"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="exam-start">Start</Label>
                <Input
                  id="exam-start"
                  type="time"
                  value={draft.time_start}
                  onChange={(e) => setDraft((prev) => ({ ...prev, time_start: e.target.value }))}
                  className="mt-1.5"
                  required
                />
              </div>
              <div>
                <Label htmlFor="exam-end">End</Label>
                <Input
                  id="exam-end"
                  type="time"
                  value={draft.time_end}
                  onChange={(e) => setDraft((prev) => ({ ...prev, time_end: e.target.value }))}
                  className="mt-1.5"
                  required
                />
              </div>
            </div>

            <div>
              <Label htmlFor="exam-room">Room / Hall</Label>
              <Input
                id="exam-room"
                value={draft.room}
                onChange={(e) => setDraft((prev) => ({ ...prev, room: e.target.value }))}
                placeholder="e.g. Hall A-101"
                className="mt-1.5"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="exam-capacity">Capacity</Label>
                <Input
                  id="exam-capacity"
                  type="number"
                  min="1"
                  max="500"
                  value={draft.capacity}
                  onChange={(e) => setDraft((prev) => ({ ...prev, capacity: e.target.value }))}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="exam-proctor">Proctor</Label>
                <Input
                  id="exam-proctor"
                  value={draft.proctor_name}
                  onChange={(e) => setDraft((prev) => ({ ...prev, proctor_name: e.target.value }))}
                  placeholder="Invigilator"
                  className="mt-1.5"
                />
              </div>
            </div>

            {roomConflict && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:col-span-2 lg:col-span-4 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Room conflict: <strong>{roomConflict.room}</strong> is already booked on {roomConflict.exam_date} ({formatTime(roomConflict.time_start)}–{formatTime(roomConflict.time_end)}) for <strong>{roomConflict.title}</strong>.
                </span>
              </div>
            )}

            <div className="flex justify-end sm:col-span-2 lg:col-span-4">
              <Button type="submit" disabled={saving || !!roomConflict} className="gap-2 bg-[#17634e] text-white hover:bg-[#124d3d]">
                <Plus className="h-4 w-4" />
                {saving ? 'Saving…' : editingId ? 'Update Exam Session' : 'Schedule Exam'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Exam Schedule List */}
        <Card className="p-5 lg:col-span-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Exam Schedule</h2>
            <div className="flex items-center gap-2">
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search course or room…"
                className="h-8 w-40 text-xs"
              />
              <Select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="h-8 w-28 text-xs">
                <option value="ALL">All Types</option>
                {EXAM_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </Select>
            </div>
          </div>

          {filteredExams.length === 0 ? (
            <EmptyState
              icon={<FileSpreadsheet className="h-6 w-6" />}
              title="No exams scheduled"
              description={canManage ? 'Use the form above to schedule an exam session.' : 'Your upcoming exam timetable will appear here.'}
            />
          ) : (
            <div className="space-y-2.5">
              {filteredExams.map((exam) => {
                const cls = firstRelation(exam.classes)
                const assignedCount = registrations.filter((r) => r.exam_id === exam.id).length
                const selected = exam.id === selectedExamId
                return (
                  <div
                    key={exam.id}
                    onClick={() => setSelectedExamId(exam.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setSelectedExamId(exam.id)
                      }
                    }}
                    className={`cursor-pointer rounded-xl border p-3.5 transition-colors ${
                      selected
                        ? 'border-[#17634e] bg-[#e8f1ec]/60 dark:border-emerald-500 dark:bg-emerald-950/30'
                        : 'border-[#e1e8e3] bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="text-[10px]">{exam.exam_type}</Badge>
                          <span className="text-xs font-semibold text-[#17634e] dark:text-emerald-400">
                            {cls?.course_code || 'COURSE'}
                          </span>
                          <Badge variant={statusBadgeVariant(exam.status)} className="text-[10px]">{exam.status}</Badge>
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{exam.title}</p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {exam.exam_date} · {formatTime(exam.time_start)}–{formatTime(exam.time_end)} · Room {exam.room}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          Seats: {assignedCount}/{exam.capacity}
                          {exam.proctor_name ? ` · Proctor: ${exam.proctor_name}` : ''}
                        </p>
                      </div>
                      {canManage && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            startEdit(exam)
                          }}
                          aria-label={`Edit ${exam.title}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        {/* Right: Selected Exam Room Allocation, Eligibility & Attendance */}
        <Card className="p-5 lg:col-span-7">
          {!selectedExam ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title="Select an exam session"
              description="Choose an exam from the schedule to view seat assignments, eligibility, and attendance."
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e1e8e3] pb-4 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{selectedExam.title}</h2>
                    <Badge variant={statusBadgeVariant(selectedExam.status)}>{selectedExam.status}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {selectedExam.exam_date} · {formatTime(selectedExam.time_start)}–{formatTime(selectedExam.time_end)} · Room {selectedExam.room} (Capacity {selectedExam.capacity})
                  </p>
                </div>

                {canManage && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={syncing}
                      onClick={() => void syncEnrolledStudents(selectedExam)}
                      className="gap-1.5 bg-[#17634e] text-white hover:bg-[#124d3d]"
                    >
                      <Users className="h-3.5 w-3.5" />
                      {syncing ? 'Syncing…' : 'Sync Class & Assign Seats'}
                    </Button>
                    {selectedExam.status === 'SCHEDULED' && (
                      <>
                        <Button type="button" size="sm" variant="outline" onClick={() => void updateExamStatus(selectedExam.id, 'COMPLETED')}>
                          Mark Completed
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => void updateExamStatus(selectedExam.id, 'CANCELLED')}>
                          Cancel Exam
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {selectedRoster.length === 0 ? (
                <EmptyState
                  icon={<DoorOpen className="h-6 w-6" />}
                  title="No students assigned yet"
                  description={
                    canManage
                      ? 'Click "Sync Class & Assign Seats" to automatically enroll active students and allocate seat numbers.'
                      : 'Your seat assignment will appear here once finalized by the examination office.'
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#e1e8e3] text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800">
                        <th className="py-2.5 pr-3">Seat</th>
                        <th className="py-2.5 pr-3">Student</th>
                        <th className="py-2.5 pr-3">Eligibility</th>
                        <th className="py-2.5">Exam Attendance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedRoster.map((reg) => {
                        const student = firstRelation(reg.students)
                        const studentUser = firstRelation(student?.users)
                        return (
                          <tr key={reg.id}>
                            <td className="py-2.5 pr-3 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
                              {canManage ? (
                                <Input
                                  value={reg.seat_number || ''}
                                  onChange={(e) => void updateRegistrationField(reg.id, { seat_number: e.target.value })}
                                  className="h-7 w-20 font-mono text-xs"
                                  aria-label="Seat number"
                                />
                              ) : (
                                reg.seat_number || '—'
                              )}
                            </td>
                            <td className="py-2.5 pr-3">
                              <p className="font-medium text-slate-900 dark:text-slate-100">
                                {studentUser?.full_name || 'Student'}
                              </p>
                              <p className="text-xs text-slate-500">{student?.student_id_number || '—'}</p>
                            </td>
                            <td className="py-2.5 pr-3">
                              {canManage ? (
                                <Select
                                  value={reg.eligibility_status}
                                  onChange={(e) =>
                                    void updateRegistrationField(reg.id, { eligibility_status: e.target.value as EligibilityStatus })
                                  }
                                  className="h-8 w-28 text-xs"
                                  aria-label="Eligibility status"
                                >
                                  <option value="ELIGIBLE">ELIGIBLE</option>
                                  <option value="HOLD">HOLD</option>
                                  <option value="EXEMPT">EXEMPT</option>
                                </Select>
                              ) : (
                                <Badge variant={eligibilityBadgeVariant(reg.eligibility_status)}>{reg.eligibility_status}</Badge>
                              )}
                            </td>
                            <td className="py-2.5">
                              {canMarkAttendance ? (
                                <Select
                                  value={reg.attendance_status}
                                  onChange={(e) =>
                                    void updateRegistrationField(reg.id, { attendance_status: e.target.value as AttendanceStatus })
                                  }
                                  className="h-8 w-28 text-xs"
                                  aria-label="Exam attendance status"
                                >
                                  <option value="PENDING">PENDING</option>
                                  <option value="PRESENT">PRESENT</option>
                                  <option value="ABSENT">ABSENT</option>
                                  <option value="EXCUSED">EXCUSED</option>
                                </Select>
                              ) : (
                                <Badge variant={attendanceBadgeVariant(reg.attendance_status)}>{reg.attendance_status}</Badge>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
