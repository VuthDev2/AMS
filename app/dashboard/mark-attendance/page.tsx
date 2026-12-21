'use client'

import { Suspense, useEffect, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { QrCode, RefreshCw, Wifi, WifiOff } from 'lucide-react'
import { Label } from '@/components/ui/label'

const OFFLINE_QUEUE_KEY = 'kit_attendance_offline_queue'

interface QueuedAttendanceBatch {
  id: string
  scheduleId: string
  date: string
  records: Array<{ student_id: string; class_schedule_id: string; status: 'PRESENT' | 'ABSENT' | 'LATE'; marked_by: string; marked_at: string }>
}

interface StudentAttendance {
  student_id: string
  student_name: string
  student_id_number: string
  status: 'PRESENT' | 'ABSENT' | 'LATE'
}

interface ClassSchedule {
  id: string
  schedule_date: string
  time_start: string
  time_end: string
}

function MarkAttendanceContent() {
  const searchParams = useSearchParams()
  const classId = searchParams.get('class')

  const [schedule, setSchedule] = useState<ClassSchedule | null>(null)
  const [students, setStudents] = useState<StudentAttendance[]>([])
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [lockHours, setLockHours] = useState(24)
  const [qrSession, setQrSession] = useState<{ code: string; expiresAt: string } | null>(null)
  const [qrBusy, setQrBusy] = useState(false)
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [pendingQueue, setPendingQueue] = useState<QueuedAttendanceBatch[]>(() => {
    if (typeof window === 'undefined') return []
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY)
      return raw ? (JSON.parse(raw) as QueuedAttendanceBatch[]) : []
    } catch {
      return []
    }
  })
  const [syncingQueue, setSyncingQueue] = useState(false)
  const selectedDateTime = new Date(`${selectedDate}T23:59:59`)
  const isLocked = Date.now() - selectedDateTime.getTime() > lockHours * 60 * 60 * 1000

  const syncOfflineQueue = async () => {
    if (pendingQueue.length === 0 || !navigator.onLine) return
    setSyncingQueue(true)
    const supabase = createClient()
    const remaining: QueuedAttendanceBatch[] = []
    for (const batch of pendingQueue) {
      const { error } = await supabase
        .from('attendance')
        .upsert(batch.records, { onConflict: 'student_id,class_schedule_id' })
      if (error) remaining.push(batch)
    }
    setPendingQueue(remaining)
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining))
    if (remaining.length === 0) {
      setMessage('Offline attendance queue synced successfully!')
    }
    setSyncingQueue(false)
  }

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true)
      void syncOfflineQueue()
    }
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  })

  const generateQrSession = async () => {
    if (!schedule) return
    setQrBusy(true)
    setMessage(null)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setQrBusy(false)
      return
    }
    const { data: lecturer } = await supabase.from('lecturers').select('id').eq('user_id', user.id).maybeSingle()
    const code = Math.random().toString(36).slice(2, 8).toUpperCase()
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString()
    const { error } = await supabase.from('attendance_qr_sessions').insert({
      class_schedule_id: schedule.id,
      code,
      expires_at: expiresAt,
      created_by: lecturer?.id ?? null,
    })
    if (error) {
      setMessage(`Could not generate QR session: ${error.message}`)
    } else {
      setQrSession({ code, expiresAt })
    }
    setQrBusy(false)
  }

  useEffect(() => {
    const loadSettings = async () => {
      const supabase = createClient()
      const { data } = await supabase.from('app_settings').select('value').eq('key', 'attendance_edit_lock_hours').maybeSingle()
      if (data?.value) setLockHours(Number(data.value))
    }
    void loadSettings()

    const loadData = async () => {
      if (!classId) {
        setLoading(false)
        return
      }

      const supabase = createClient()

      // Get class schedule for today
      const { data: schedules } = await supabase
        .from('class_schedule')
        .select('*')
        .eq('class_id', classId)
        .eq('schedule_date', selectedDate)
        .single()

      if (schedules) {
        setSchedule(schedules)
      }

      // Get enrolled students
      const { data: enrollments } = await supabase
        .from('class_enrollments')
        .select(`
          student_id,
          students(student_id_number, users(full_name))
        `)
        .eq('class_id', classId)

      if (enrollments) {
        const studentsList: StudentAttendance[] = enrollments.map((e: any) => ({
          student_id: e.student_id,
          student_name: e.students?.users?.full_name || 'Unknown',
          student_id_number: e.students?.student_id_number || 'N/A',
          status: 'PRESENT',
        }))
        setStudents(studentsList)
      }

      setLoading(false)
    }

    loadData()
  }, [classId, selectedDate])

  const handleStatusChange = (studentId: string, status: 'PRESENT' | 'ABSENT' | 'LATE') => {
    setStudents((prev) =>
      prev.map((s) =>
        s.student_id === studentId ? { ...s, status } : s
      )
    )
  }

  const handleMarkAllPresent = () => {
    setStudents((prev) => prev.map((s) => ({ ...s, status: 'PRESENT' })))
  }

  const handleSave = async () => {
    if (!schedule) {
      setMessage('No class schedule found for this date')
      return
    }

    if (isLocked) {
      setMessage('Attendance records are locked after 24 hours and cannot be changed')
      return
    }

    setSaving(true)
    const supabase = createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      setSaving(false)
      return
    }

    const { data: lecturer } = await supabase
      .from('lecturers')
      .select('id')
      .eq('user_id', user.id)
      .single()

    if (!lecturer) {
      setMessage('Lecturer profile not found')
      setSaving(false)
      return
    }

    const attendanceRecords = students.map((s) => ({
      student_id: s.student_id,
      class_schedule_id: schedule.id,
      status: s.status,
      marked_by: lecturer.id,
      marked_at: new Date().toISOString(),
    }))

    if (!navigator.onLine) {
      const nextQueue = [
        ...pendingQueue,
        { id: `${schedule.id}-${Date.now()}`, scheduleId: schedule.id, date: selectedDate, records: attendanceRecords },
      ]
      setPendingQueue(nextQueue)
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(nextQueue))
      setMessage('Offline: attendance queued locally and will sync automatically when online.')
      setSaving(false)
      return
    }

    const { error } = await supabase
      .from('attendance')
      .upsert(attendanceRecords, { onConflict: 'student_id,class_schedule_id' })

    if (error) {
      const nextQueue = [
        ...pendingQueue,
        { id: `${schedule.id}-${Date.now()}`, scheduleId: schedule.id, date: selectedDate, records: attendanceRecords },
      ]
      setPendingQueue(nextQueue)
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(nextQueue))
      setMessage(`Network issue (${error.message}). Saved to offline queue for retry.`)
    } else {
      setMessage('Attendance saved successfully!')
    }

    setSaving(false)
  }

  if (loading) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 bg-gray-200 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
      <PageHeader title={<LocalizedText>Mark Attendance</LocalizedText>} description="Record student attendance for your class" />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e1e8e3] bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          {isOnline ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
              <Wifi className="h-3.5 w-3.5" /> Online
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600">
              <WifiOff className="h-3.5 w-3.5" /> Offline Mode (changes queue locally)
            </span>
          )}
          <span className="text-slate-400">·</span>
          <span className="text-slate-600 dark:text-slate-300">
            Pending sync queue: <strong>{pendingQueue.length}</strong>
          </span>
        </div>
        {pendingQueue.length > 0 && isOnline && (
          <Button type="button" size="sm" variant="outline" disabled={syncingQueue} onClick={() => void syncOfflineQueue()} className="h-7 gap-1.5 text-xs">
            <RefreshCw className={`h-3 w-3 ${syncingQueue ? 'animate-spin' : ''}`} />
            {syncingQueue ? 'Syncing…' : 'Sync Queue Now'}
          </Button>
        )}
      </div>

      <Card className="p-4 sm:p-6 border border-gray-200 rounded-lg mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <Label htmlFor="date" className="block text-sm font-medium text-gray-700 mb-2">
              Select Date
            </Label>
            <Input
              id="date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-700 outline-none transition"
            />
          </div>
          {schedule && (
            <div className="flex flex-wrap items-center gap-3 text-right">
              <div>
                <p className="text-sm text-gray-600">Class Time</p>
                <p className="font-medium text-gray-900">
                  {schedule.time_start} - {schedule.time_end}
                </p>
              </div>
              {!isLocked && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" onClick={handleMarkAllPresent}>
                    Mark All Present
                  </Button>
                  <Button type="button" variant="outline" disabled={qrBusy} onClick={() => void generateQrSession()} className="gap-2">
                    <QrCode className="h-4 w-4" />
                    {qrBusy ? 'Generating…' : 'Generate QR Check-in'}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
        {qrSession && (
          <div className="mt-4 flex flex-col items-center gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row dark:border-emerald-900 dark:bg-emerald-950/30">
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(`${typeof window !== 'undefined' ? window.location.origin : ''}/dashboard/attendance?qr=${qrSession.code}`)}`}
              alt="Attendance QR Code"
              className="h-36 w-36 rounded-lg border border-white bg-white p-1 shadow-xs"
            />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Active 10-Minute Check-in Code
              </p>
              <p className="mt-1 font-mono text-3xl font-extrabold tracking-[0.2em] text-slate-900 dark:text-white">
                {qrSession.code}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Students can scan this QR code or enter the code on their Attendance page. Expires at{' '}
                {new Date(qrSession.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
              </p>
            </div>
          </div>
        )}
        {isLocked && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Attendance for this date is locked because the 24-hour edit window has passed.
          </div>
        )}
      </Card>

      {students.length === 0 ? (
        <Card className="p-8 border border-gray-200 rounded-lg text-center">
          <p className="text-gray-600">No students enrolled in this class or no schedule for this date</p>
        </Card>
      ) : (
        <>
          <Card className="border border-gray-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <Table className="w-full">
                <TableHeader>
                  <TableRow className="bg-gray-50 border-b border-gray-200">
                    <TableHead className="px-6 py-3 text-left text-sm font-semibold text-gray-900">Student Name</TableHead>
                    <TableHead className="px-6 py-3 text-left text-sm font-semibold text-gray-900">Student ID</TableHead>
                    <TableHead className="px-6 py-3 text-center text-sm font-semibold text-gray-900">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {students.map((student, idx) => (
                    <TableRow
                      key={student.student_id}
                      className={`border-b border-gray-200 ${idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}
                    >
                      <TableCell className="px-6 py-4 text-sm text-gray-900">{student.student_name}</TableCell>
                      <TableCell className="px-6 py-4 text-sm text-gray-600">{student.student_id_number}</TableCell>
                      <TableCell className="px-6 py-4">
                        <div className="flex gap-2 justify-center">
                          <Button
                            onClick={() => handleStatusChange(student.student_id, 'PRESENT')}
                            className={`px-3 py-1 rounded-lg text-sm font-medium transition ${
                              student.status === 'PRESENT'
                                ? 'bg-green-100 text-green-800'
                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                          >
                            Present
                          </Button>
                          <Button
                            onClick={() => handleStatusChange(student.student_id, 'LATE')}
                            className={`px-3 py-1 rounded-lg text-sm font-medium transition ${
                              student.status === 'LATE'
                                ? 'bg-yellow-100 text-yellow-800'
                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                          >
                            Late
                          </Button>
                          <Button
                            onClick={() => handleStatusChange(student.student_id, 'ABSENT')}
                            className={`px-3 py-1 rounded-lg text-sm font-medium transition ${
                              student.status === 'ABSENT'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                          >
                            Absent
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>

          {message && (
            <div className={`mt-6 p-4 rounded-lg ${
              message.includes('successfully')
                ? 'bg-green-50 border border-green-200 text-green-800'
                : 'bg-red-50 border border-red-200 text-red-800'
            }`}>
              {message}
            </div>
          )}

          <div className="mt-4 sm:mt-6 flex gap-4">
            <Button
              onClick={handleSave}
              disabled={saving || isLocked}
              className="bg-green-700 hover:bg-green-700 text-white font-medium px-6 py-2 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Attendance'}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

export default function MarkAttendancePage() {
  return (
    <Suspense
      fallback={
        <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-20 bg-gray-200 rounded-lg animate-pulse" />
            ))}
          </div>
        </div>
      }
    >
      <MarkAttendanceContent />
    </Suspense>
  )
}
