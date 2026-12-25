'use client'

import { useEffect, useMemo, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import Link from 'next/link'
import dynamic from 'next/dynamic'

const AttendanceByClassChart = dynamic(() => import('@/components/dashboard/analytics-charts').then((m) => m.AttendanceByClassChart), { ssr: false, loading: () => <div className="h-[320px] animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" /> })
const AttendanceStatusChart = dynamic(() => import('@/components/dashboard/analytics-charts').then((m) => m.AttendanceStatusChart), { ssr: false, loading: () => <div className="h-[320px] animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" /> })
const LeaveTrendChart = dynamic(() => import('@/components/dashboard/analytics-charts').then((m) => m.LeaveTrendChart), { ssr: false, loading: () => <div className="h-[320px] animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" /> })
import { AlertTriangle, Download, FileText, TrendingUp, Users } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'

interface AttendanceReport {
  id: string
  percentage: number
  status: string
  total_classes: number
  attended: number
  absent: number
  late: number
  classes?: {
    course_code?: string
    course_name?: string
  } | null
}

interface LeaveRequest {
  id: string
  status: string
  leave_type: string
  created_at: string
}

export default function AnalyticsPage() {
  const [attendanceReports, setAttendanceReports] = useState<AttendanceReport[]>([])
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const loadAnalytics = async () => {
      const supabase = createClient()

      const [{ data: reports }, { data: leaves }] = await Promise.all([
        supabase
          .from('attendance_reports')
          .select('id, class_id, percentage, status, total_classes, attended, absent, late')
          .order('percentage', { ascending: true }),
        supabase
          .from('leave_requests')
          .select('id, status, leave_type, created_at')
          .order('created_at', { ascending: false }),
      ])

      const classIds = Array.from(new Set((reports ?? []).map((r: any) => r.class_id).filter(Boolean)))
      const { data: classRows } = classIds.length
        ? await supabase.from('classes').select('id, course_code, course_name').in('id', classIds)
        : { data: [] }
      const classMap = new Map((classRows ?? []).map((c: any) => [c.id, c]))
      const reportsWithClasses = (reports ?? []).map((r: any) => ({
        ...r,
        classes: classMap.get(r.class_id) ?? null,
      }))

      setAttendanceReports((reportsWithClasses as AttendanceReport[]) ?? [])
      setLeaveRequests((leaves as LeaveRequest[]) ?? [])
      setLoading(false)
    }

    loadAnalytics()
  }, [])

  const summary = useMemo(() => {
    const averageAttendance = attendanceReports.length
      ? attendanceReports.reduce((sum, report) => sum + Number(report.percentage || 0), 0) / attendanceReports.length
      : 0
    const atRisk = attendanceReports.filter((report) => report.status !== 'OK').length
    const approved = leaveRequests.filter((leave) => leave.status === 'APPROVED').length
    const rejected = leaveRequests.filter((leave) => leave.status === 'REJECTED').length
    const pending = leaveRequests.filter((leave) => leave.status === 'PENDING').length
    const decided = approved + rejected

    return {
      averageAttendance,
      atRisk,
      pending,
      approvalRate: decided ? (approved / decided) * 100 : 0,
    }
  }, [attendanceReports, leaveRequests])

  const classData = useMemo(() => {
    const grouped = new Map<string, { className: string; total: number; count: number }>()

    attendanceReports.forEach((report) => {
      const className = report.classes?.course_code || 'Unassigned'
      const existing = grouped.get(className) ?? { className, total: 0, count: 0 }
      existing.total += Number(report.percentage || 0)
      existing.count += 1
      grouped.set(className, existing)
    })

    return Array.from(grouped.values()).map((item) => ({
      className: item.className,
      attendance: Math.round(item.total / item.count),
    }))
  }, [attendanceReports])

  const statusDistribution = useMemo(() => {
    const counts = { OK: 0, AT_RISK: 0, CRITICAL: 0 }
    attendanceReports.forEach((report) => {
      if (report.status === 'OK') counts.OK += 1
      else if (report.status === 'AT_RISK') counts.AT_RISK += 1
      else counts.CRITICAL += 1
    })
    return [
      { name: 'On track', value: counts.OK, color: '#16a34a' },
      { name: 'At risk', value: counts.AT_RISK, color: '#d97706' },
      { name: 'Critical', value: counts.CRITICAL, color: '#dc2626' },
    ].filter((item) => item.value > 0)
  }, [attendanceReports])

  const leaveTrend = useMemo(() => {
    const counts = new Map<string, { month: string; approved: number; rejected: number; pending: number }>()

    leaveRequests.forEach((leave) => {
      const month = new Date(leave.created_at).toLocaleDateString('en-US', { month: 'short' })
      const item = counts.get(month) ?? { month, approved: 0, rejected: 0, pending: 0 }
      if (leave.status === 'APPROVED') item.approved += 1
      if (leave.status === 'REJECTED') item.rejected += 1
      if (leave.status === 'PENDING') item.pending += 1
      counts.set(month, item)
    })

    return Array.from(counts.values()).reverse()
  }, [leaveRequests])

  const downloadCsv = () => {
    const rows = [
      ['Course Code', 'Course Name', 'Percentage', 'Status', 'Total Classes', 'Present', 'Absent', 'Late'],
      ...attendanceReports.map((report) => [
        report.classes?.course_code ?? '',
        report.classes?.course_name ?? '',
        String(report.percentage ?? 0),
        report.status ?? '',
        String(report.total_classes ?? 0),
        String(report.attended ?? 0),
        String(report.absent ?? 0),
        String(report.late ?? 0),
      ]),
    ]
    const csv = rows.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'salms-attendance-report.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (loading) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-28 rounded-lg bg-gray-200 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-col gap-3 sm:mb-8 sm:gap-4 sm:flex-row sm:items-center sm:justify-between">
        <PageHeader title={<LocalizedText>Department Analytics</LocalizedText>} description="Monitor attendance health, leave trends, and intervention priorities." />
        <div className="flex gap-3">
          <Button onClick={downloadCsv} className="bg-green-700 hover:bg-green-700 text-white">
            <Download className="h-4 w-4 mr-2" />
            CSV
          </Button>
          <Button className="bg-gray-900 hover:bg-gray-800 text-white" asChild>
            <Link href="/dashboard/reports">
              <FileText className="h-4 w-4 mr-2" />
              Reports
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-4 sm:gap-6 sm:mb-8 md:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4 sm:p-6 border border-gray-200 rounded-lg">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600 sm:text-sm">Average Attendance</h3>
            <TrendingUp className="h-5 w-5 text-green-700" />
          </div>
          <p className="text-2xl font-bold text-gray-900 sm:text-3xl">{summary.averageAttendance.toFixed(1)}%</p>
        </Card>
        <Card className="p-4 sm:p-6 border border-gray-200 rounded-lg">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600 sm:text-sm">At-Risk Students</h3>
            <AlertTriangle className="h-5 w-5 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 sm:text-3xl">{summary.atRisk}</p>
        </Card>
        <Card className="p-4 sm:p-6 border border-gray-200 rounded-lg">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600 sm:text-sm">Pending Leaves</h3>
            <Users className="h-5 w-5 text-green-700" />
          </div>
          <p className="text-2xl font-bold text-gray-900 sm:text-3xl">{summary.pending}</p>
        </Card>
        <Card className="p-4 sm:p-6 border border-gray-200 rounded-lg">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600 sm:text-sm">Leave Approval Rate</h3>
            <FileText className="h-5 w-5 text-green-700" />
          </div>
          <p className="text-2xl font-bold text-gray-900 sm:text-3xl">{summary.approvalRate.toFixed(1)}%</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        <Card className="p-4 sm:p-6 border border-gray-200 rounded-lg">
          <h2 className="text-lg font-semibold text-gray-900 mb-6">Attendance by Class</h2>
          <AttendanceByClassChart data={classData} />
        </Card>

        <Card className="p-4 sm:p-6 border border-gray-200 rounded-lg">
          <h2 className="text-lg font-semibold text-gray-900 mb-6">Attendance Status Distribution</h2>
          <AttendanceStatusChart data={statusDistribution} />
        </Card>

        <Card className="p-4 sm:p-6 border border-gray-200 rounded-lg">
          <h2 className="text-lg font-semibold text-gray-900 mb-6">Leave Status Trends</h2>
          <LeaveTrendChart data={leaveTrend} />
        </Card>
      </div>
    </div>
  )
}
