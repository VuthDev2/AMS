'use client'

import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ClipboardCheck, FileText, Users } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'

interface LeaveAttachment {
  id: string
  file_type: string
  file_size: number
}

interface LeaveReview {
  id: string
  student_name: string
  student_user_id: string | null
  leave_type: string
  reason: string
  date_from: string
  date_to: string
  status: string
  student_id: string
  attachments: LeaveAttachment[]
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

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function durationInDays(from: string, to: string) {
  return Math.ceil((new Date(to).getTime() - new Date(from).getTime()) / (1000 * 60 * 60 * 24)) + 1
}

function leaveTypeLabel(type: string) {
  const label = type.replace(/_/g, ' ').toLowerCase()
  return `${label.charAt(0).toUpperCase()}${label.slice(1)} leave`
}

export default function LeaveReviewsPage() {
  const [leaves, setLeaves] = useState<LeaveReview[]>([])
  const [loading, setLoading] = useState(true)
  const [userRole, setUserRole] = useState<string | null>(null)
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadLeaves = async () => {
      const supabase = createClient()

      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (!user) {
        setLoading(false)
        return
      }

      const { data: userData } = await supabase
        .from('users')
        .select('role')
        .eq('id', user.id)
        .single()

      if (!userData) {
        setLoading(false)
        return
      }
      setUserRole(userData.role)

      const { data: termData } = await supabase
        .from('academic_terms')
        .select('name, starts_on, ends_on')
        .eq('is_current', true)
        .maybeSingle()
      if (termData) setTerm(termData as AcademicTerm)

      let query = supabase.from('leave_requests').select(`
        id,
        leave_type,
        reason,
        date_from,
        date_to,
        status,
        student_id,
        students(user_id, users(full_name))
      `).eq('status', 'PENDING')

      if (userData.role === 'LECTURER') {
        const { data: lecturer } = await supabase
          .from('lecturers')
          .select('id')
          .eq('user_id', user.id)
          .single()

        if (lecturer) {
          const { data: classes } = await supabase
            .from('classes')
            .select('id')
            .eq('lecturer_id', lecturer.id)

          const classIds = (classes ?? []).map((row: any) => row.id)
          if (classIds.length === 0) {
            setLeaves([])
            setLoading(false)
            return
          }

          const { data: enrollments } = await supabase
            .from('class_enrollments')
            .select('student_id')
            .in('class_id', classIds)
            .eq('status', 'ENROLLED')

          const studentIds = Array.from(new Set((enrollments ?? []).map((row: any) => row.student_id)))
          if (studentIds.length === 0) {
            setLeaves([])
            setLoading(false)
            return
          }
          query = query.in('student_id', studentIds)
        }
      }

      const { data: leaveData } = await query.order('created_at', { ascending: false })

      if (leaveData) {
        const leaveIds = leaveData.map((l: any) => l.id)
        const { data: attachmentData } = leaveIds.length
          ? await supabase.from('leave_attachments').select('id, leave_request_id, file_type, file_size').in('leave_request_id', leaveIds)
          : { data: [] }
        const attachmentsByLeave = new Map<string, LeaveAttachment[]>()
        for (const row of (attachmentData ?? []) as any[]) {
          const list = attachmentsByLeave.get(row.leave_request_id) ?? []
          list.push({ id: row.id, file_type: row.file_type, file_size: row.file_size })
          attachmentsByLeave.set(row.leave_request_id, list)
        }
        const formatted = leaveData.map((l: any) => ({
          id: l.id,
          student_name: l.students?.users?.full_name || 'Unknown',
          student_user_id: l.students?.user_id || null,
          leave_type: l.leave_type,
          reason: l.reason,
          date_from: l.date_from,
          date_to: l.date_to,
          status: l.status,
          student_id: l.student_id,
          attachments: attachmentsByLeave.get(l.id) ?? [],
        }))
        setLeaves(formatted)
      }

      setLoading(false)
    }

    loadLeaves()
  }, [])

  const handleApprove = async (leave: LeaveReview) => {
    const supabase = createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) return

    const { error } = await supabase
      .from('leave_requests')
      .update({
        status: 'APPROVED',
        reviewed_by: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', leave.id)

    if (!error) {
      if (leave.student_user_id) {
        await supabase.from('notifications').insert({
          user_id: leave.student_user_id,
          title: 'Leave request approved',
          message: `Your ${leave.leave_type.toLowerCase()} leave from ${new Date(leave.date_from).toLocaleDateString()} to ${new Date(leave.date_to).toLocaleDateString()} has been approved.`,
        })
      }
      setLeaves((prev) => prev.filter((l) => l.id !== leave.id))
    }
  }

  const handleReject = async (leave: LeaveReview) => {
    if (!rejectionReason.trim()) {
      setError('Please provide a rejection reason.')
      return
    }

    const supabase = createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) return

    const { error } = await supabase
      .from('leave_requests')
      .update({
        status: 'REJECTED',
        rejection_reason: rejectionReason,
        reviewed_by: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq('id', leave.id)

    if (!error) {
      if (leave.student_user_id) {
        await supabase.from('notifications').insert({
          user_id: leave.student_user_id,
          title: 'Leave request rejected',
          message: `Your ${leave.leave_type.toLowerCase()} leave request was rejected. Reason: ${rejectionReason}`,
        })
      }
      setLeaves((prev) => prev.filter((l) => l.id !== leave.id))
      setReviewingId(null)
      setRejectionReason('')
    }
  }

  const summary = useMemo(() => ({
    pending: leaves.length,
    days: leaves.reduce((total, leave) => total + durationInDays(leave.date_from, leave.date_to), 0),
    withDocuments: leaves.filter((leave) => leave.attachments.length > 0).length,
    students: new Set(leaves.map((leave) => leave.student_id)).size,
  }), [leaves])

  const statCards = [
    { label: 'Pending review', value: summary.pending, helper: 'Requests awaiting a decision', icon: ClipboardCheck },
    { label: 'Days requested', value: summary.days, helper: 'Across all pending requests', icon: CalendarDays },
    { label: 'With documents', value: summary.withDocuments, helper: 'Supporting evidence attached', icon: FileText },
    { label: 'Students affected', value: summary.students, helper: 'Distinct students in the queue', icon: Users },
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

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Leave Requests Review</LocalizedText>}
        description={userRole === 'LECTURER'
          ? 'Review leave requests submitted by students enrolled in your classes.'
          : 'Review and act on pending student leave requests across the institution.'}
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

      {error && (
        <Alert variant="destructive" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40"><AlertDescription>{error}</AlertDescription></Alert>
      )}

      <div className="mt-4 sm:mt-6 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Review queue</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {leaves.length} {leaves.length === 1 ? 'request' : 'requests'} pending a decision
          </p>
        </div>
      </div>

      {leaves.length === 0 ? (
        <Card className="mt-4 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No pending leave requests</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">New student requests will appear here for review.</p>
        </Card>
      ) : (
        <div className="mt-4 space-y-4">
          {leaves.map((leave) => (
            <Card key={leave.id} className="p-5">
              <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-slate-800">
                <div className="min-w-0 flex-1">
                  <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{leave.student_name}</h3>
                  <p className="mt-0.5 text-[13px] text-slate-600 dark:text-slate-400">
                    {leaveTypeLabel(leave.leave_type)} · {leave.reason}
                  </p>
                </div>
                <Badge variant="warning" className="w-fit shrink-0 whitespace-nowrap">{leave.status}</Badge>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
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
                  <p className="mt-1 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                    {durationInDays(leave.date_from, leave.date_to)} {durationInDays(leave.date_from, leave.date_to) === 1 ? 'day' : 'days'}
                  </p>
                </div>
              </div>

              {leave.attachments.length > 0 && (
                <div className="mt-4">
                  <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Supporting documents</p>
                  <div className="flex flex-wrap gap-2">
                    {leave.attachments.map((attachment) => (
                      <a
                        key={attachment.id}
                        href={`/api/documents/${attachment.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                      >
                        View document ({attachment.file_type.split('/')[1]?.toUpperCase() ?? 'FILE'})
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {reviewingId === leave.id ? (
                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                  <Label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Rejection reason (required)
                  </Label>
                  <Textarea
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    className="w-full"
                    rows={3}
                    placeholder="Provide a reason for rejection…"
                  />
                </div>
              ) : null}

              <div className="mt-4 flex gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                {reviewingId === leave.id ? (
                  <>
                    <Button
                      onClick={() => void handleReject(leave)}
                      className="flex-1 bg-red-600 text-white hover:bg-red-700"
                    >
                      Confirm rejection
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setReviewingId(null)
                        setRejectionReason('')
                      }}
                      className="flex-1"
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      onClick={() => void handleApprove(leave)}
                      className="flex-1 bg-emerald-800 text-white hover:bg-emerald-900"
                    >
                      Approve
                    </Button>
                    <Button
                      onClick={() => setReviewingId(leave.id)}
                      className="flex-1 bg-red-600 text-white hover:bg-red-700"
                    >
                      Reject
                    </Button>
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
