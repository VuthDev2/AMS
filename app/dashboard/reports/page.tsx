'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Download, FileSpreadsheet } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { LocalizedText } from '@/components/providers/app-preferences'
import { firstRelation, type Relationship } from '@/lib/neon/relations'
import { computeAttendanceMetrics, EXPORT_ROW_LIMIT, formatCampusDateTime } from '@/lib/integration/policies'

type ReportTab = 'RPT-AMS-01' | 'RPT-AMS-02' | 'RPT-AMS-03' | 'RPT-AMS-04'

interface EnrollmentRow {
  id: string
  status: string
  enrolled_at: string
  student?: Relationship<{ student_id_number: string | null; program: string | null; user?: Relationship<{ full_name: string }> }>
  cls?: Relationship<{ course_code: string; course_name: string; semester: string }>
}

interface AttendanceEntry {
  student_id: string
  class_schedule_id: string
  status: 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED'
}

interface ScheduleEntry {
  id: string
  class_id: string
  session_status: string
}

interface ClassRow {
  id: string
  course_code: string
  course_name: string
  semester: string
  offering_status: string
  lecturer_id: string | null
}

interface StudentRow {
  id: string
  student_id_number: string | null
  user?: Relationship<{ full_name: string }>
}

interface AssignmentRow {
  class_id: string
  status: string
  review_flagged: boolean
}

export default function ReportsPage() {
  const [activeTab, setActiveTab] = useState<ReportTab>('RPT-AMS-01')
  const [search, setSearch] = useState('')
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([])
  const [attendance, setAttendance] = useState<AttendanceEntry[]>([])
  const [schedules, setSchedules] = useState<ScheduleEntry[]>([])
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [students, setStudents] = useState<StudentRow[]>([])
  const [assignments, setAssignments] = useState<AssignmentRow[]>([])
  const [absenceThreshold, setAbsenceThreshold] = useState(20)
  const [minSessions, setMinSessions] = useState(5)
  const [generatedAt, setGeneratedAt] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadReports = useCallback(async () => {
    setError('')
    const neon = createClient()
    const [enrRes, attRes, schRes, clsRes, stuRes, asgRes, polRes] = await Promise.all([
      neon
        .from('class_enrollments')
        .select('id, status, enrolled_at, student:students(student_id_number, program, user:users(full_name)), cls:classes(course_code, course_name, semester)')
        .order('enrolled_at', { ascending: false })
        .limit(EXPORT_ROW_LIMIT),
      neon.from('attendance').select('student_id, class_schedule_id, status').limit(EXPORT_ROW_LIMIT),
      neon.from('class_schedule').select('id, class_id, session_status'),
      neon.from('classes').select('id, course_code, course_name, semester, offering_status, lecturer_id').order('course_code'),
      neon.from('students').select('id, student_id_number, user:users(full_name)'),
      neon.from('teaching_assignments').select('class_id, status, review_flagged'),
      neon.from('ams_policies').select('policy_id, value_text').in('policy_id', ['POL-AMS-08', 'POL-AMS-08-MIN']),
    ])

    if (enrRes.error) setError(enrRes.error.message)
    setEnrollments((enrRes.data as EnrollmentRow[]) || [])
    setAttendance((attRes.data as AttendanceEntry[]) || [])
    setSchedules((schRes.data as ScheduleEntry[]) || [])
    setClasses((clsRes.data as ClassRow[]) || [])
    setStudents((stuRes.data as StudentRow[]) || [])
    setAssignments((asgRes.data as AssignmentRow[]) || [])

    for (const p of (polRes.data || []) as Array<{ policy_id: string; value_text: string }>) {
      if (p.policy_id === 'POL-AMS-08' && Number.isFinite(Number(p.value_text))) {
        setAbsenceThreshold(Number(p.value_text))
      }
      if (p.policy_id === 'POL-AMS-08-MIN' && Number.isFinite(Number(p.value_text))) {
        setMinSessions(Number(p.value_text))
      }
    }

    setGeneratedAt(new Date().toISOString())
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadReports()
  }, [loadReports])

  // RPT-AMS-02: Attendance by student
  const studentAttendanceRows = useMemo(() => {
    const countsByStudent = new Map<string, { present: number; late: number; absent: number; excused: number }>()
    for (const a of attendance) {
      const c = countsByStudent.get(a.student_id) || { present: 0, late: 0, absent: 0, excused: 0 }
      if (a.status === 'PRESENT') c.present += 1
      else if (a.status === 'LATE') c.late += 1
      else if (a.status === 'ABSENT') c.absent += 1
      else if (a.status === 'EXCUSED') c.excused += 1
      countsByStudent.set(a.student_id, c)
    }

    return students
      .map((s) => {
        const c = countsByStudent.get(s.id) || { present: 0, late: 0, absent: 0, excused: 0 }
        const metrics = computeAttendanceMetrics(c, { minSessions, absenceThresholdPct: absenceThreshold })
        return {
          id: s.id,
          studentNumber: s.student_id_number || '—',
          studentName: firstRelation(s.user)?.full_name || 'Student',
          ...c,
          ...metrics,
        }
      })
      .filter((r) => r.countedSessions + r.excused > 0)
  }, [absenceThreshold, attendance, minSessions, students])

  // RPT-AMS-03: Attendance by offering (POOLED counts per PUB03!)
  const offeringAttendanceRows = useMemo(() => {
    const scheduleToClass = new Map(schedules.map((s) => [s.id, s.class_id]))
    const countsByClass = new Map<string, { present: number; late: number; absent: number; excused: number }>()
    for (const a of attendance) {
      const classId = scheduleToClass.get(a.class_schedule_id)
      if (!classId) continue
      const c = countsByClass.get(classId) || { present: 0, late: 0, absent: 0, excused: 0 }
      if (a.status === 'PRESENT') c.present += 1
      else if (a.status === 'LATE') c.late += 1
      else if (a.status === 'ABSENT') c.absent += 1
      else if (a.status === 'EXCUSED') c.excused += 1
      countsByClass.set(classId, c)
    }

    return classes.map((cls) => {
      const clsSchedules = schedules.filter((s) => s.class_id === cls.id)
      const held = clsSchedules.filter((s) => s.session_status !== 'CANCELLED').length
      const cancelled = clsSchedules.filter((s) => s.session_status === 'CANCELLED').length
      const c = countsByClass.get(cls.id) || { present: 0, late: 0, absent: 0, excused: 0 }
      const metrics = computeAttendanceMetrics(c, { minSessions, absenceThresholdPct: absenceThreshold })
      return {
        id: cls.id,
        courseCode: cls.course_code,
        courseName: cls.course_name,
        semester: cls.semester,
        held,
        cancelled,
        pooledRate: metrics.attendanceRate,
        counted: metrics.countedSessions,
      }
    })
  }, [absenceThreshold, attendance, classes, minSessions, schedules])

  // RPT-AMS-04: Operational attention list
  const attentionRows = useMemo(() => {
    return classes
      .map((cls) => {
        const reasons: string[] = []
        const activeAssignments = assignments.filter((a) => a.class_id === cls.id && a.status === 'ACTIVE')
        if (!cls.lecturer_id && activeAssignments.length === 0) reasons.push('No instructor assigned')
        if (activeAssignments.some((a) => a.review_flagged)) reasons.push('Flagged instructor')
        if (!schedules.some((s) => s.class_id === cls.id && s.session_status !== 'CANCELLED')) {
          reasons.push('No scheduled session')
        }
        return { id: cls.id, courseCode: cls.course_code, courseName: cls.course_name, status: cls.offering_status, reasons }
      })
      .filter((r) => r.reasons.length > 0)
  }, [assignments, classes, schedules])

  const q = search.trim().toLowerCase()

  const exportCsv = () => {
    let rows: string[][] = []
    if (activeTab === 'RPT-AMS-01') {
      rows = [
        ['Student ID', 'Student Name', 'Program', 'Course', 'Section', 'Status', 'Enrolled Date (ICT)'],
        ...enrollments.slice(0, EXPORT_ROW_LIMIT).map((e) => {
          const st = firstRelation(e.student)
          const cls = firstRelation(e.cls)
          return [
            st?.student_id_number || '—',
            firstRelation(st?.user)?.full_name || 'Student',
            st?.program || '—',
            cls?.course_code || '—',
            cls?.semester || '—',
            e.status,
            formatCampusDateTime(e.enrolled_at),
          ]
        }),
      ]
    } else if (activeTab === 'RPT-AMS-02') {
      rows = [
        ['Student ID', 'Student Name', 'Present', 'Late', 'Absent', 'Excused', 'Attendance %', 'Absence %', 'High Absence Flag'],
        ...studentAttendanceRows.slice(0, EXPORT_ROW_LIMIT).map((r) => [
          r.studentNumber,
          r.studentName,
          String(r.present),
          String(r.late),
          String(r.absent),
          String(r.excused),
          r.attendanceRate.toFixed(2),
          r.absenceRate.toFixed(2),
          r.highAbsenceFlag ? 'YES' : 'NO',
        ]),
      ]
    } else if (activeTab === 'RPT-AMS-03') {
      rows = [
        ['Course Code', 'Course Name', 'Semester', 'Sessions Held', 'Cancelled', 'Pooled Attendance %'],
        ...offeringAttendanceRows.slice(0, EXPORT_ROW_LIMIT).map((r) => [
          r.courseCode,
          r.courseName,
          r.semester,
          String(r.held),
          String(r.cancelled),
          r.pooledRate.toFixed(2),
        ]),
      ]
    } else {
      rows = [
        ['Course Code', 'Course Name', 'Offering Status', 'Attention Reasons'],
        ...attentionRows.slice(0, EXPORT_ROW_LIMIT).map((r) => [
          r.courseCode,
          r.courseName,
          r.status,
          r.reasons.join('; '),
        ]),
      ]
    }

    const csv = rows.map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${activeTab.toLowerCase()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) {
    return (
      <div className="p-8 text-sm text-slate-500">Loading canonical reports…</div>
    )
  }

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <AcademicHeader
        eyebrow={`Generated ${formatCampusDateTime(generatedAt)} (Asia/Phnom_Penh) · Synthetic demonstration data`}
        title={<LocalizedText>Academic Reports (RPT-AMS-01–04)</LocalizedText>}
        description={`Official operational reporting with pooled attendance rates, EXCUSED exclusion, and ${EXPORT_ROW_LIMIT.toLocaleString()}-row export limit (POL-AMS-11).`}
        actions={
          <Button type="button" onClick={exportCsv} className="gap-2 bg-[#17634e] text-white hover:bg-[#124d3d]">
            <Download className="h-4 w-4" />
            Export CSV ({activeTab})
          </Button>
        }
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['RPT-AMS-01', 'Enrollment'],
              ['RPT-AMS-02', 'Attendance by Student'],
              ['RPT-AMS-03', 'Attendance by Offering'],
              ['RPT-AMS-04', 'Operational Attention'],
            ] as const
          ).map(([id, label]) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={activeTab === id ? 'default' : 'outline'}
              onClick={() => setActiveTab(id)}
              className={activeTab === id ? 'bg-[#17634e] text-white hover:bg-[#124d3d]' : ''}
            >
              {id}: {label}
            </Button>
          ))}
        </div>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter report rows…"
          className="h-9 w-56 text-xs"
        />
      </div>

      <Card className="p-5">
        {activeTab === 'RPT-AMS-01' && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Program</TableHead>
                <TableHead>Course & Term</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Effective (ICT)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {enrollments
                .filter((e) => {
                  if (!q) return true
                  const st = firstRelation(e.student)
                  const cls = firstRelation(e.cls)
                  return `${firstRelation(st?.user)?.full_name || ''} ${st?.student_id_number || ''} ${cls?.course_code || ''}`.toLowerCase().includes(q)
                })
                .map((e) => {
                  const st = firstRelation(e.student)
                  const cls = firstRelation(e.cls)
                  return (
                    <TableRow key={e.id}>
                      <TableCell>
                        <p className="font-medium">{firstRelation(st?.user)?.full_name || 'Student'}</p>
                        <p className="text-xs text-slate-500">{st?.student_id_number || '—'}</p>
                      </TableCell>
                      <TableCell className="text-xs">{st?.program || '—'}</TableCell>
                      <TableCell className="text-xs">{cls?.course_code} · {cls?.semester}</TableCell>
                      <TableCell><Badge variant={e.status === 'ENROLLED' ? 'success' : 'secondary'}>{e.status}</Badge></TableCell>
                      <TableCell className="text-xs">{formatCampusDateTime(e.enrolled_at)}</TableCell>
                    </TableRow>
                  )
                })}
            </TableBody>
          </Table>
        )}

        {activeTab === 'RPT-AMS-02' && (
          studentAttendanceRows.length === 0 ? (
            <EmptyState icon={<FileSpreadsheet className="h-6 w-6" />} title="No attendance records yet" description="Student attendance metrics will appear once sessions are recorded." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Present</TableHead>
                  <TableHead>Late</TableHead>
                  <TableHead>Absent</TableHead>
                  <TableHead>Excused</TableHead>
                  <TableHead>Rate</TableHead>
                  <TableHead>Flag (≥{absenceThreshold}%)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {studentAttendanceRows
                  .filter((r) => !q || `${r.studentName} ${r.studentNumber}`.toLowerCase().includes(q))
                  .map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <p className="font-medium">{r.studentName}</p>
                        <p className="text-xs text-slate-500">{r.studentNumber}</p>
                      </TableCell>
                      <TableCell>{r.present}</TableCell>
                      <TableCell>{r.late}</TableCell>
                      <TableCell>{r.absent}</TableCell>
                      <TableCell>{r.excused}</TableCell>
                      <TableCell className="font-semibold">{r.attendanceRate.toFixed(2)}%</TableCell>
                      <TableCell>
                        {r.highAbsenceFlag ? <Badge variant="destructive">High Absence</Badge> : <Badge variant="success">OK</Badge>}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          )
        )}

        {activeTab === 'RPT-AMS-03' && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Course Offering</TableHead>
                <TableHead>Term</TableHead>
                <TableHead>Sessions Held</TableHead>
                <TableHead>Cancelled</TableHead>
                <TableHead>Pooled Attendance Rate</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {offeringAttendanceRows
                .filter((r) => !q || `${r.courseCode} ${r.courseName} ${r.semester}`.toLowerCase().includes(q))
                .map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <p className="font-medium">{r.courseCode}</p>
                      <p className="text-xs text-slate-500">{r.courseName}</p>
                    </TableCell>
                    <TableCell className="text-xs">{r.semester}</TableCell>
                    <TableCell>{r.held}</TableCell>
                    <TableCell>{r.cancelled}</TableCell>
                    <TableCell className="font-semibold">{r.counted > 0 ? `${r.pooledRate.toFixed(2)}%` : '—'}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        )}

        {activeTab === 'RPT-AMS-04' && (
          attentionRows.length === 0 ? (
            <EmptyState icon={<AlertTriangle className="h-6 w-6" />} title="All offerings healthy" description="No offerings are missing an instructor, flagged, or lacking scheduled sessions." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Offering</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Attention Reasons</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {attentionRows
                  .filter((r) => !q || `${r.courseCode} ${r.courseName} ${r.reasons.join(' ')}`.toLowerCase().includes(q))
                  .map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <p className="font-medium">{r.courseCode}</p>
                        <p className="text-xs text-slate-500">{r.courseName}</p>
                      </TableCell>
                      <TableCell><Badge variant="secondary">{r.status}</Badge></TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          {r.reasons.map((reason) => (
                            <Badge key={reason} variant="warning" className="text-[11px]">{reason}</Badge>
                          ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          )
        )}
      </Card>
    </div>
  )
}
