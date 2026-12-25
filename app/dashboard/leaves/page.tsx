'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Heart,
  Pill,
  Stethoscope,
  User,
} from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { LocalizedText } from '@/components/providers/app-preferences'

interface LeaveAttachment {
  id: string
  file_type: string
  file_size: number
}

interface LeaveRequest {
  id: string
  leave_type: string
  reason: string
  date_from: string
  date_to: string
  status: string
  rejection_reason?: string
  created_at: string
  attachments?: LeaveAttachment[]
  student_name?: string
  student_id_number?: string | null
  student_user_id?: string | null
}

interface AcademicTerm {
  name: string
  starts_on: string
  ends_on: string
}

const STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'destructive',
  CANCELLED: 'secondary',
}

const TYPE_META: Record<string, { label: string; icon: typeof Stethoscope }> = {
  SICK: { label: 'Sick leave', icon: Stethoscope },
  PERSONAL: { label: 'Personal leave', icon: User },
  EMERGENCY: { label: 'Emergency leave', icon: AlertTriangle },
  MEDICAL: { label: 'Medical leave', icon: Pill },
  COMPASSIONATE: { label: 'Compassionate leave', icon: Heart },
}

function formatTermDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  return `${date.getDate()} ${date.toLocaleDateString('en-US', { month: 'short' })} ${date.getFullYear()}`
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function durationInDays(from: string, to: string) {
  return Math.ceil((new Date(to).getTime() - new Date(from).getTime()) / (1000 * 60 * 60 * 24)) + 1
}

export default function LeavesPage() {
  const [leaves, setLeaves] = useState<LeaveRequest[]>([])
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [loading, setLoading] = useState(true)
  const [role, setRole] = useState('')
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const router = useRouter()

  useEffect(() => {
    const loadLeaves = async () => {
      const supabase = createClient()

      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) return

      const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
      const userRole = profile?.role ?? ''
      setRole(userRole)

      const { data: termData } = await supabase
        .from('academic_terms')
        .select('name, starts_on, ends_on')
        .eq('is_current', true)
        .maybeSingle()
      if (termData) setTerm(termData as AcademicTerm)

      if (userRole !== 'STUDENT') {
        const { data: leaveData } = await supabase
          .from('leave_requests')
          .select('*, students(user_id, student_id_number, users(full_name))')
          .order('created_at', { ascending: false })

        if (leaveData) {
          const leaveIds = leaveData.map((l: any) => l.id)
          const { data: attachmentData } = leaveIds.length
            ? await supabase.from('leave_attachments').select('id, leave_request_id, file_type, file_size').in('leave_request_id', leaveIds)
            : { data: [] }
          const byLeave = new Map<string, LeaveAttachment[]>()
          for (const row of (attachmentData ?? []) as any[]) {
            const list = byLeave.get(row.leave_request_id) ?? []
            list.push({ id: row.id, file_type: row.file_type, file_size: row.file_size })
            byLeave.set(row.leave_request_id, list)
          }
          setLeaves(leaveData.map((l: any) => ({
            id: l.id,
            leave_type: l.leave_type,
            reason: l.reason,
            date_from: l.date_from,
            date_to: l.date_to,
            status: l.status,
            rejection_reason: l.rejection_reason,
            created_at: l.created_at,
            attachments: byLeave.get(l.id) ?? [],
            student_name: l.students?.users?.full_name || 'Unknown student',
            student_id_number: l.students?.student_id_number || null,
            student_user_id: l.students?.user_id || null,
          })))
        }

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

      const { data: leaveData } = await supabase
        .from('leave_requests')
        .select('*')
        .eq('student_id', student.id)
        .order('created_at', { ascending: false })

      if (leaveData) {
        const leaveIds = leaveData.map((l: any) => l.id)
        const { data: attachmentData } = leaveIds.length
          ? await supabase.from('leave_attachments').select('id, leave_request_id, file_type, file_size').in('leave_request_id', leaveIds)
          : { data: [] }
        const byLeave = new Map<string, LeaveAttachment[]>()
        for (const row of (attachmentData ?? []) as any[]) {
          const list = byLeave.get(row.leave_request_id) ?? []
          list.push({ id: row.id, file_type: row.file_type, file_size: row.file_size })
          byLeave.set(row.leave_request_id, list)
        }
        setLeaves(leaveData.map((l: any) => ({ ...l, attachments: byLeave.get(l.id) ?? [] })))
      }

      setLoading(false)
    }

    loadLeaves()
  }, [])

  const summary = useMemo(() => ({
    total: leaves.length,
    pending: leaves.filter((leave) => leave.status === 'PENDING').length,
    approved: leaves.filter((leave) => leave.status === 'APPROVED').length,
    days: leaves
      .filter((leave) => leave.status === 'APPROVED')
      .reduce((total, leave) => total + durationInDays(leave.date_from, leave.date_to), 0),
  }), [leaves])

  const handleApprove = async (leave: LeaveRequest) => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { error } = await supabase
      .from('leave_requests')
      .update({ status: 'APPROVED', reviewed_by: user.id, updated_at: new Date().toISOString() })
      .eq('id', leave.id)
    if (!error) {
      if (leave.student_user_id) {
        await supabase.from('notifications').insert({
          user_id: leave.student_user_id,
          title: 'Leave request approved',
          message: `Your ${leave.leave_type.toLowerCase()} leave from ${new Date(leave.date_from).toLocaleDateString()} to ${new Date(leave.date_to).toLocaleDateString()} has been approved.`,
        })
      }
      setLeaves((prev) => prev.map((l) => l.id === leave.id ? { ...l, status: 'APPROVED' } : l))
    } else setReviewError(error.message)
  }

  const handleReject = async (leave: LeaveRequest) => {
    if (!rejectionReason.trim()) {
      setReviewError('Please provide a rejection reason.')
      return
    }
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { error } = await supabase
      .from('leave_requests')
      .update({ status: 'REJECTED', rejection_reason: rejectionReason, reviewed_by: user.id, updated_at: new Date().toISOString() })
      .eq('id', leave.id)
    if (!error) {
      if (leave.student_user_id) {
        await supabase.from('notifications').insert({
          user_id: leave.student_user_id,
          title: 'Leave request rejected',
          message: `Your ${leave.leave_type.toLowerCase()} leave request was rejected. Reason: ${rejectionReason}`,
        })
      }
      setLeaves((prev) => prev.map((l) => l.id === leave.id ? { ...l, status: 'REJECTED', rejection_reason: rejectionReason } : l))
      setReviewingId(null)
      setRejectionReason('')
    } else setReviewError(error.message)
  }

  const statCards = [
    { label: 'Leave requests', value: summary.total, helper: 'Submitted on your record', icon: ClipboardList },
    { label: 'Pending review', value: summary.pending, helper: 'Awaiting a decision', icon: Clock },
    { label: 'Approved', value: summary.approved, helper: 'Accepted absences', icon: CheckCircle2 },
    { label: 'Approved days', value: summary.days, helper: 'Leave days approved on record', icon: CalendarCheck },
  ]

  if (loading) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-gray-200 rounded-lg animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  if (role && role !== 'STUDENT') {
    const filteredLeaves = statusFilter === 'ALL' ? leaves : leaves.filter((leave) => leave.status === statusFilter)
    const staffSummary = {
      total: leaves.length,
      pending: leaves.filter((leave) => leave.status === 'PENDING').length,
      approved: leaves.filter((leave) => leave.status === 'APPROVED').length,
      rejected: leaves.filter((leave) => leave.status === 'REJECTED').length,
    }
    return (
      <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <AcademicHeader
          title={<LocalizedText>Leave Requests</LocalizedText>}
          description="Review all student leave requests across the institution."
        />

        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {[
            { label: 'Total requests', value: staffSummary.total, helper: 'All leave requests on record', icon: ClipboardList },
            { label: 'Pending review', value: staffSummary.pending, helper: 'Awaiting a decision', icon: Clock },
            { label: 'Approved', value: staffSummary.approved, helper: 'Accepted absences', icon: CheckCircle2 },
            { label: 'Rejected', value: staffSummary.rejected, helper: 'Declined requests', icon: AlertTriangle },
          ].map((stat) => {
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

        {reviewError && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40">{reviewError}</div>
        )}

        <Card className="mt-5 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <Label htmlFor="leave-status-filter" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Status</Label>
              <Select id="leave-status-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="w-48">
                <option value="ALL">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </Select>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing <span className="font-medium text-slate-700 dark:text-slate-200">{filteredLeaves.length}</span> of {leaves.length} requests
            </p>
          </div>
        </Card>

        {filteredLeaves.length === 0 ? (
          <Card className="mt-4 p-10 text-center">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No leave requests found</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">New student requests will appear here.</p>
          </Card>
        ) : (
          <div className="mt-4 space-y-4">
            {filteredLeaves.map((leave) => {
              const meta = TYPE_META[leave.leave_type] ?? { label: leave.leave_type.replace(/_/g, ' '), icon: FileText }
              const Icon = meta.icon
              const daysCount = durationInDays(leave.date_from, leave.date_to)
              return (
                <Card key={leave.id} className="p-5">
                  <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-slate-800">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{leave.student_name || 'Unknown student'}</h3>
                        <p className="mt-0.5 text-[13px] text-slate-600 dark:text-slate-400">{meta.label} · {leave.reason}</p>
                        {leave.student_id_number && <p className="mt-0.5 text-[11px] text-slate-400">{leave.student_id_number}</p>}
                      </div>
                    </div>
                    <Badge variant={STATUS_VARIANTS[leave.status] ?? 'secondary'} className="w-fit shrink-0 whitespace-nowrap">{leave.status}</Badge>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">From</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{formatDate(leave.date_from)}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">To</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{formatDate(leave.date_to)}</p>
                    </div>
                    <div className="rounded-lg border border-emerald-200/70 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Duration</p>
                      <p className="mt-1 text-sm font-semibold text-emerald-800 dark:text-emerald-300">{daysCount} {daysCount === 1 ? 'day' : 'days'}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Submitted</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{formatDate(leave.created_at)}</p>
                    </div>
                  </div>

                  {(leave.attachments ?? []).length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {(leave.attachments ?? []).map((attachment) => (
                        <a
                          key={attachment.id}
                          href={`/api/documents/${attachment.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          View document ({attachment.file_type.split('/')[1]?.toUpperCase() ?? 'FILE'})
                        </a>
                      ))}
                    </div>
                  )}

                  {leave.status === 'REJECTED' && leave.rejection_reason && (
                    <div className="mt-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-semibold">Rejection reason</p>
                        <p className="mt-0.5">{leave.rejection_reason}</p>
                      </div>
                    </div>
                  )}

                  {leave.status === 'PENDING' && (
                    reviewingId === leave.id ? (
                      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                        <Label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Rejection reason (required)</Label>
                        <Textarea value={rejectionReason} onChange={(e) => setRejectionReason(e.target.value)} className="w-full" rows={3} placeholder="Provide a reason for rejection…" />
                      </div>
                    ) : null
                  )}

                  {leave.status === 'PENDING' && (
                    <div className="mt-4 flex gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                      {reviewingId === leave.id ? (
                        <>
                          <Button onClick={() => void handleReject(leave)} className="flex-1 bg-red-600 text-white hover:bg-red-700">Confirm rejection</Button>
                          <Button variant="outline" onClick={() => { setReviewingId(null); setRejectionReason('') }} className="flex-1">Cancel</Button>
                        </>
                      ) : (
                        <>
                          <Button onClick={() => void handleApprove(leave)} className="flex-1 bg-emerald-800 text-white hover:bg-emerald-900">Approve</Button>
                          <Button onClick={() => setReviewingId(leave.id)} className="flex-1 bg-red-600 text-white hover:bg-red-700">Reject</Button>
                        </>
                      )}
                    </div>
                  )}
                </Card>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Leave Requests</LocalizedText>}
        description="Submit leave of absence requests and track their approval status."
        actions={(
          <Button className="bg-emerald-800 text-white hover:bg-emerald-900" asChild>
            <Link href="/dashboard/leaves/new">Request leave</Link>
          </Button>
        )}
      />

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

      <div className="mt-4 sm:mt-6 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Leave history</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {leaves.length} {leaves.length === 1 ? 'request' : 'requests'} on record
          </p>
        </div>
      </div>

      {leaves.length === 0 ? (
        <Card className="mt-4 p-10 text-center">
          <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <FileText className="h-5 w-5" />
          </span>
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No leave requests yet</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Create your first leave request to manage your absences.</p>
          <Button className="mt-4 bg-emerald-800 text-white hover:bg-emerald-900" asChild>
            <Link href="/dashboard/leaves/new">Create leave request</Link>
          </Button>
        </Card>
      ) : (
        <div className="mt-4 space-y-4">
          {leaves.map((leave) => {
            const meta = TYPE_META[leave.leave_type] ?? { label: leave.leave_type.replace(/_/g, ' '), icon: FileText }
            const Icon = meta.icon
            const daysCount = durationInDays(leave.date_from, leave.date_to)
            return (
              <Card key={leave.id} className="p-5">
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-slate-800">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{meta.label}</h3>
                      <p className="mt-0.5 text-[13px] text-slate-600 dark:text-slate-400">{leave.reason}</p>
                    </div>
                  </div>
                  <Badge variant={STATUS_VARIANTS[leave.status] ?? 'secondary'} className="w-fit shrink-0 whitespace-nowrap">{leave.status}</Badge>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">From</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{formatDate(leave.date_from)}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">To</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{formatDate(leave.date_to)}</p>
                  </div>
                  <div className="rounded-lg border border-emerald-200/70 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Duration</p>
                    <p className="mt-1 text-sm font-semibold text-emerald-800 dark:text-emerald-300">{daysCount} {daysCount === 1 ? 'day' : 'days'}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Submitted</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">{formatDate(leave.created_at)}</p>
                  </div>
                </div>

                {(leave.attachments ?? []).length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(leave.attachments ?? []).map((attachment) => (
                      <a
                        key={attachment.id}
                        href={`/api/documents/${attachment.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        View document ({attachment.file_type.split('/')[1]?.toUpperCase() ?? 'FILE'})
                      </a>
                    ))}
                  </div>
                )}

                {leave.status === 'REJECTED' && leave.rejection_reason && (
                  <div className="mt-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">Rejection reason</p>
                      <p className="mt-0.5">{leave.rejection_reason}</p>
                    </div>
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
