'use client'

import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { AlertTriangle, Download, Search, ShieldAlert } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Input } from '@/components/ui/input'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'

interface AtRiskRecord {
  id: string
  studentName: string
  studentNumber: string
  courseCode: string
  courseName: string
  percentage: number
  gradePct: number | null
  riskScore: number
  riskTier: 'HIGH' | 'MEDIUM' | 'LOW'
  factors: string[]
  status: string
  absent: number
  late: number
}

function computeRisk(attendancePct: number, absent: number, late: number, gradePct: number | null) {
  let score = 0
  const factors: string[] = []

  if (attendancePct < 60) {
    score += 55
    factors.push(`Critical attendance (${attendancePct.toFixed(0)}%)`)
  } else if (attendancePct < 75) {
    score += 35
    factors.push(`Low attendance (${attendancePct.toFixed(0)}%)`)
  }

  if (gradePct !== null) {
    if (gradePct < 50) {
      score += 35
      factors.push(`Failing grade (${gradePct.toFixed(0)}%)`)
    } else if (gradePct < 65) {
      score += 20
      factors.push(`Borderline grade (${gradePct.toFixed(0)}%)`)
    }
  }

  if (absent >= 4) {
    score += 10
    factors.push(`${absent} absences`)
  } else if (late >= 4) {
    score += 5
    factors.push(`${late} late arrivals`)
  }

  const riskScore = Math.min(100, score)
  const riskTier: 'HIGH' | 'MEDIUM' | 'LOW' = riskScore >= 60 ? 'HIGH' : riskScore >= 35 ? 'MEDIUM' : 'LOW'
  return { riskScore, riskTier, factors }
}

export default function AtRiskPage() {
  const [records, setRecords] = useState<AtRiskRecord[]>([])
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadRecords = async () => {
      const supabase = createClient()
      const { data } = await supabase
        .from('attendance_reports')
        .select('id, student_id, class_id, percentage, status, absent, late')
        .in('status', ['AT_RISK', 'CRITICAL'])
        .order('percentage', { ascending: true })

      const studentIds = Array.from(new Set((data ?? []).map((r: any) => r.student_id).filter(Boolean)))
      const classIds = Array.from(new Set((data ?? []).map((r: any) => r.class_id).filter(Boolean)))
      const [{ data: studentRows }, { data: classRows }, { data: gradeRows }] = await Promise.all([
        studentIds.length ? supabase.from('students').select('id, student_id_number, user:users(full_name)').in('id', studentIds) : Promise.resolve({ data: [] }),
        classIds.length ? supabase.from('classes').select('id, course_code, course_name').in('id', classIds) : Promise.resolve({ data: [] }),
        studentIds.length ? supabase.from('course_grades').select('student_id, class_id, score, max_score').in('student_id', studentIds) : Promise.resolve({ data: [] }),
      ])
      const studentMap = new Map((studentRows ?? []).map((s: any) => [s.id, s]))
      const classMap = new Map((classRows ?? []).map((c: any) => [c.id, c]))
      const gradeMap = new Map<string, number>()
      for (const g of (gradeRows ?? []) as Array<{ student_id: string; class_id: string; score: number; max_score: number }>) {
        const pct = Number(g.max_score) > 0 ? (Number(g.score) / Number(g.max_score)) * 100 : 0
        gradeMap.set(`${g.student_id}:${g.class_id}`, pct)
      }

      const formatted: AtRiskRecord[] = (data ?? []).map((record: any) => {
        const student = studentMap.get(record.student_id)
        const cls = classMap.get(record.class_id)
        const percentage = Number(record.percentage ?? 0)
        const absent = Number(record.absent ?? 0)
        const late = Number(record.late ?? 0)
        const gradePct = gradeMap.get(`${record.student_id}:${record.class_id}`) ?? null
        const { riskScore, riskTier, factors } = computeRisk(percentage, absent, late, gradePct)
        return {
          id: record.id,
          studentName: student?.user?.full_name ?? student?.users?.full_name ?? 'Unknown Student',
          studentNumber: student?.student_id_number ?? 'N/A',
          courseCode: cls?.course_code ?? 'N/A',
          courseName: cls?.course_name ?? 'Unknown Class',
          percentage,
          gradePct,
          riskScore,
          riskTier,
          factors,
          status: record.status ?? 'AT_RISK',
          absent,
          late,
        }
      })

      formatted.sort((a, b) => b.riskScore - a.riskScore)
      setRecords(formatted)
      setLoading(false)
    }

    void loadRecords()
  }, [])

  const filteredRecords = records.filter((record) => {
    const haystack = `${record.studentName} ${record.studentNumber} ${record.courseCode} ${record.courseName} ${record.factors.join(' ')}`.toLowerCase()
    return haystack.includes(filter.toLowerCase())
  })

  const downloadCsv = () => {
    const rows = [
      ['Student', 'Student ID', 'Course', 'Course Name', 'Risk Score', 'Risk Tier', 'Attendance', 'Grade', 'Contributing Factors'],
      ...filteredRecords.map((record) => [
        record.studentName,
        record.studentNumber,
        record.courseCode,
        record.courseName,
        String(record.riskScore),
        record.riskTier,
        `${record.percentage.toFixed(1)}%`,
        record.gradePct !== null ? `${record.gradePct.toFixed(1)}%` : 'N/A',
        record.factors.join('; '),
      ]),
    ]
    const csv = rows.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'kit-early-warning-report.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (loading) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <div className="space-y-4">
          {[1, 2, 3].map((item) => (
            <div key={item} className="h-20 rounded-lg bg-gray-200 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
        <PageHeader
          title={<LocalizedText>Predictive Early Warning</LocalizedText>}
          description="Explainable risk scoring combining attendance, absences, and course grade performance."
          className="mb-0 flex-1 border-b-0 pb-0"
        />
        <Button onClick={downloadCsv} className="bg-[#17634e] text-white hover:bg-[#124d3d]">
          <Download className="mr-2 h-4 w-4" />
          Export CSV
        </Button>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center justify-between p-4">
          <div>
            <p className="text-xs font-medium text-slate-500">High Risk (60+)</p>
            <p className="mt-1 text-2xl font-bold text-red-600">{records.filter((r) => r.riskTier === 'HIGH').length}</p>
          </div>
          <ShieldAlert className="h-5 w-5 text-red-600" />
        </Card>
        <Card className="flex items-center justify-between p-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Medium Risk (35–59)</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">{records.filter((r) => r.riskTier === 'MEDIUM').length}</p>
          </div>
          <AlertTriangle className="h-5 w-5 text-amber-600" />
        </Card>
        <Card className="flex items-center justify-between p-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Flagged</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{records.length}</p>
          </div>
          <AlertTriangle className="h-5 w-5 text-[#17634e]" />
        </Card>
      </div>

      <Card className="mb-6 p-4">
        <Label className="flex items-center gap-3">
          <Search className="h-5 w-5 text-gray-400" />
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="w-full text-sm outline-none"
            placeholder="Filter by student, ID, course, or risk factor…"
          />
        </Label>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="w-full">
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Course</TableHead>
                <TableHead>Risk Score</TableHead>
                <TableHead>Attendance / Grade</TableHead>
                <TableHead>Explainable Factors</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecords.map((record) => (
                <TableRow key={record.id}>
                  <TableCell>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{record.studentName}</p>
                    <p className="text-xs text-slate-500">{record.studentNumber}</p>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{record.courseCode}</p>
                    <p className="text-xs text-slate-500">{record.courseName}</p>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">{record.riskScore}/100</span>
                      <Badge variant={record.riskTier === 'HIGH' ? 'destructive' : record.riskTier === 'MEDIUM' ? 'warning' : 'secondary'}>
                        {record.riskTier}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-red-700 dark:text-red-400">{record.percentage.toFixed(1)}%</span> att
                    {record.gradePct !== null ? ` · ${record.gradePct.toFixed(1)}% grade` : ''}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {record.factors.map((factor) => (
                        <span
                          key={factor}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {factor}
                        </span>
                      ))}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filteredRecords.length === 0 && (
                <TableRow>
                  <TableCell className="px-5 py-10 text-center text-gray-500" colSpan={5}>No at-risk students found.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  )
}
