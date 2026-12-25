'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarClock, CalendarDays, FileCheck2, Stethoscope } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'

interface AcademicTerm {
  name: string
  starts_on: string
  ends_on: string
}

const LEAVE_TYPES: Record<string, string> = {
  SICK: 'Sick leave',
  PERSONAL: 'Personal leave',
  EMERGENCY: 'Emergency leave',
  MEDICAL: 'Medical leave',
  COMPASSIONATE: 'Compassionate leave',
}

function formatTermDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  return `${date.getDate()} ${date.toLocaleDateString('en-US', { month: 'short' })} ${date.getFullYear()}`
}

export default function NewLeavePage() {
  const [leaveType, setLeaveType] = useState('SICK')
  const [reason, setReason] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [attachment, setAttachment] = useState<File | null>(null)
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const router = useRouter()

  useEffect(() => {
    const loadTerm = async () => {
      const supabase = createClient()
      const { data } = await supabase
        .from('academic_terms')
        .select('name, starts_on, ends_on')
        .eq('is_current', true)
        .maybeSingle()
      if (data) setTerm(data as AcademicTerm)
    }
    void loadTerm()
  }, [])

  const duration = useMemo(() => {
    if (!dateFrom || !dateTo) return 0
    const days = Math.ceil((new Date(dateTo).getTime() - new Date(dateFrom).getTime()) / (1000 * 60 * 60 * 24)) + 1
    return days > 0 ? days : 0
  }, [dateFrom, dateTo])

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)

    if (!reason.trim()) {
      setError('Please provide a reason for your leave request')
      return
    }

    if (!dateFrom || !dateTo) {
      setError('Please select both from and to dates')
      return
    }

    if (new Date(dateFrom) > new Date(dateTo)) {
      setError('From date cannot be after to date')
      return
    }

    if (leaveType === 'MEDICAL' && !attachment) {
      setError('Medical leave requires a supporting certificate or document')
      return
    }

    setLoading(true)

    const supabase = createClient()

    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      setError('Please log in to submit a leave request')
      setLoading(false)
      return
    }

    const { data: student } = await supabase
      .from('students')
      .select('id')
      .eq('user_id', user.id)
      .single()

    if (!student) {
      setError('Student profile not found')
      setLoading(false)
      return
    }

    const { data: leaveRequest, error: insertError } = await supabase
      .from('leave_requests')
      .insert([
        {
          student_id: student.id,
          leave_type: leaveType,
          reason: reason,
          date_from: dateFrom,
          date_to: dateTo,
          status: 'PENDING',
        },
      ])
      .select('id')
      .single()

    if (insertError) {
      setError(insertError.message)
      setLoading(false)
      return
    }

    // Notify staff/HOD/admin reviewers via SECURITY DEFINER function (bypasses RLS).
    if (leaveRequest?.id) {
      await supabase.rpc('notify_staff_on_leave_submission', { p_leave_id: leaveRequest.id })
    }

    if (attachment && leaveRequest) {
      const formData = new FormData()
      formData.set('leaveRequestId', leaveRequest.id)
      formData.set('file', attachment)
      let response: Response
      try {
        response = await fetch('/api/leave-attachments', {
          method: 'POST',
          body: formData,
        })
      } catch (uploadError) {
        setError(
          `Leave saved, but document upload failed: ${
            uploadError instanceof Error ? uploadError.message : 'Unable to reach the upload service.'
          }`,
        )
        setLoading(false)
        return
      }

      if (!response.ok) {
        const result = await response.json()
        setError(`Leave saved, but document upload failed: ${result.error ?? 'Unknown error'}`)
        setLoading(false)
        return
      }
    }

    setSuccess(true)
    setTimeout(() => {
      router.push('/dashboard/leaves')
    }, 2000)
  }

  if (success) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <Card className="p-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/60">
            <svg className="h-8 w-8 text-emerald-800 dark:text-emerald-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="mb-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">Leave request submitted</h2>
          <p className="mb-6 text-sm text-slate-600 dark:text-slate-400">Your leave request has been submitted for review. Staff will process it shortly.</p>
          <p className="text-xs text-slate-500 dark:text-slate-500">Redirecting…</p>
        </Card>
      </div>
    )
  }

  const statCards = [
    { label: 'Requested duration', value: duration ? `${duration} ${duration === 1 ? 'day' : 'days'}` : '—', helper: 'Inclusive of both dates', icon: CalendarDays },
    { label: 'Leave type', value: LEAVE_TYPES[leaveType] ?? leaveType, helper: leaveType === 'MEDICAL' ? 'Document required' : 'No supporting document required', icon: Stethoscope },
    { label: 'Supporting document', value: attachment ? 'Attached' : 'None', helper: attachment ? attachment.name : leaveType === 'MEDICAL' ? 'Required for medical leave' : 'Optional for this type', icon: FileCheck2 },
    { label: 'Current term', value: term?.name ?? '—', helper: term ? `${formatTermDate(term.starts_on)} – ${formatTermDate(term.ends_on)}` : 'Academic calendar', icon: CalendarClock },
  ]

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Request Leave</LocalizedText>}
        description="Submit a leave of absence request for review by staff and your head of department."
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
              <p className="mt-3 truncate text-[1.35rem] font-semibold leading-tight tracking-tight text-slate-900 dark:text-slate-100">{stat.value}</p>
              <p className="mt-2 truncate text-xs leading-5 text-slate-500 dark:text-slate-400">{stat.helper}</p>
            </Card>
          )
        })}
      </div>

      <Card className="mt-4 sm:mt-6 p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CalendarDays className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Leave request details</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">All requests are reviewed within one working day.</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4 sm:space-y-5">
          <div>
            <Label htmlFor="leaveType" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Leave type
            </Label>
            <Select
              id="leaveType"
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
              className="w-full sm:max-w-sm"
            >
              <option value="SICK">Sick Leave</option>
              <option value="PERSONAL">Personal Leave</option>
              <option value="EMERGENCY">Emergency Leave</option>
              <option value="MEDICAL">Medical Leave</option>
              <option value="COMPASSIONATE">Compassionate Leave</option>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="dateFrom" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                From date
              </Label>
              <Input
                id="dateFrom"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                required
                className="w-full"
              />
            </div>

            <div>
              <Label htmlFor="dateTo" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                To date
              </Label>
              <Input
                id="dateTo"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                required
                className="w-full"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="reason" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Reason for leave
            </Label>
            <Textarea
              id="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              rows={4}
              className="w-full"
              placeholder="Explain why you are requesting leave…"
            />
          </div>

          <div>
            <Label htmlFor="attachment" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Supporting document {leaveType === 'MEDICAL' ? '(required)' : '(optional)'}
            </Label>
            <Input
              id="attachment"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => setAttachment(e.target.files?.[0] ?? null)}
              className="w-full"
            />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Upload medical certificates or supporting evidence as PDF or image files.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row dark:border-slate-800">
            <Button
              type="submit"
              disabled={loading}
              className="bg-emerald-800 text-white hover:bg-emerald-900"
            >
              {loading ? 'Submitting…' : 'Submit request'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.back()}
            >
              Cancel
            </Button>
          </div>
        </form>
      </Card>

      <Card className="mt-5 p-5">
        <h3 className="text-[13px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Leave policy notes</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] leading-6 text-slate-600 dark:text-slate-400">
          <li>Leave requests are typically reviewed within 24 hours.</li>
          <li>Medical leaves may require supporting documents.</li>
          <li>Absence without approved leave will affect your attendance record.</li>
          <li>You can track the status of every request from the leave list.</li>
        </ul>
      </Card>
    </div>
  )
}
