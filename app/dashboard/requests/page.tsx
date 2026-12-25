'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ClipboardCheck, Clock, FileText } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Spinner } from '@/components/ui/spinner'
import { LocalizedText } from '@/components/providers/app-preferences'
import { firstRelation, type Relationship } from '@/lib/neon/relations'

interface RequestRow {
  id: string
  request_type: string
  description: string
  status: string
  resolution: string | null
  created_at: string
  student?: Relationship<{ student_id_number: string | null; user: Relationship<{ full_name: string }> }>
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

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function humanizeType(type: string) {
  const labels: Record<string, string> = {
    TRANSCRIPT: 'Transcript',
    CERTIFICATE: 'Certificate',
    ENROLLMENT_LETTER: 'Enrollment letter',
    OTHER: 'Other request',
  }
  return labels[type] ?? type.replace(/_/g, ' ').toLowerCase()
}

const STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'destructive' | 'info' | 'secondary'> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'destructive',
  COMPLETED: 'info',
}

export default function RequestsPage() {
  const [role, setRole] = useState('')
  const [studentId, setStudentId] = useState('')
  const [userId, setUserId] = useState('')
  const [requests, setRequests] = useState<RequestRow[]>([])
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [form, setForm] = useState({ request_type: 'TRANSCRIPT', description: '' })
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { status: string; resolution: string }>>({})

  const isStaff = ['ADMIN', 'STAFF', 'HOD'].includes(role)

  const load = async () => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setError('Sign in to view requests.'); setLoading(false); return }
    setUserId(user.id)
    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
    if (!profile) { setLoading(false); return }
    setRole(profile.role)

    const { data: termData } = await supabase
      .from('academic_terms')
      .select('name, starts_on, ends_on')
      .eq('is_current', true)
      .maybeSingle()
    if (termData) setTerm(termData as AcademicTerm)

    if (profile.role === 'STUDENT') {
      const { data: student } = await supabase.from('students').select('id').eq('user_id', user.id).single()
      if (student) setStudentId(student.id)
    }
    let query = supabase.from('student_requests').select('id, request_type, description, status, resolution, created_at, student:students(student_id_number, user:users(full_name))').order('created_at', { ascending: false })
    if (profile.role === 'STUDENT' && studentId) query = query.eq('student_id', studentId)
    const { data, error: queryError } = await query
    if (queryError) setError(queryError.message)
    else setRequests((data as RequestRow[]) ?? [])
    setLoading(false)
  }

  useEffect(() => { void load() }, [studentId])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!studentId) return
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: insertError } = await supabase.from('student_requests').insert({
      student_id: studentId,
      request_type: form.request_type,
      description: form.description.trim(),
    })
    if (insertError) setError(insertError.message)
    else {
      setForm({ request_type: 'TRANSCRIPT', description: '' })
      setMessage('Request submitted.')
      await load()
    }
    setSaving(false)
  }

  const review = async (id: string) => {
    const draft = reviewDrafts[id] ?? { status: 'APPROVED', resolution: '' }
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: updateError } = await supabase.from('student_requests').update({
      status: draft.status,
      resolution: draft.resolution.trim() || null,
      reviewed_by: userId,
      reviewed_at: new Date().toISOString(),
    }).eq('id', id)
    if (updateError) setError(updateError.message)
    else {
      setMessage('Request reviewed.')
      await load()
    }
    setSaving(false)
  }

  const summary = useMemo(() => ({
    total: requests.length,
    pending: requests.filter((request) => request.status === 'PENDING').length,
    approved: requests.filter((request) => request.status === 'APPROVED').length,
    completed: requests.filter((request) => request.status === 'COMPLETED').length,
  }), [requests])

  const statCards = [
    { label: 'Total requests', value: summary.total, helper: term ? term.name : 'All submitted requests', icon: FileText },
    { label: 'Pending review', value: summary.pending, helper: 'Awaiting a decision', icon: Clock },
    { label: 'Approved', value: summary.approved, helper: 'Ready for processing', icon: CheckCircle2 },
    { label: 'Completed', value: summary.completed, helper: 'Resolved requests', icon: ClipboardCheck },
  ]

  if (loading) {
    return <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8"><div className="flex items-center gap-2 py-10 text-sm text-slate-600 dark:text-slate-400"><Spinner /> Loading requests…</div></div>
  }

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Requests & Forms</LocalizedText>}
        description={isStaff ? 'Review and resolve student administrative requests.' : 'Submit and track administrative requests for your academic record.'}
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

      {error && <Alert variant="destructive" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40"><AlertDescription>{error}</AlertDescription></Alert>}
      {message && <Alert variant="success" className="mt-5 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/40"><AlertDescription>{message}</AlertDescription></Alert>}

      {role === 'STUDENT' && (
        <Card className="mt-5 p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <FileText className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">New request</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Submit a request to the registrar or student services office.</p>
            </div>
          </div>
          <form onSubmit={submit} className="mt-4 space-y-3">
            <div>
              <Label htmlFor="request-type" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Request type</Label>
              <Select id="request-type" value={form.request_type} onChange={(event) => setForm({ ...form, request_type: event.target.value })} className="max-w-sm">
                <option value="TRANSCRIPT">Transcript</option>
                <option value="CERTIFICATE">Certificate</option>
                <option value="ENROLLMENT_LETTER">Enrollment letter</option>
                <option value="OTHER">Other</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="request-description" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Description</Label>
              <Textarea id="request-description" required maxLength={1000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Describe your request" rows={4} />
            </div>
            <Button disabled={saving || !studentId} className="bg-emerald-800 text-white hover:bg-emerald-900">{saving ? 'Submitting…' : 'Submit request'}</Button>
          </form>
        </Card>
      )}

      <div className="mt-4 sm:mt-6 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Request history</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{requests.length} {requests.length === 1 ? 'request' : 'requests'} on record</p>
        </div>
      </div>

      {requests.length === 0 ? (
        <Card className="mt-4 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No requests found</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isStaff ? 'Student requests will appear here once submitted.' : 'Submit a request above to get started.'}
          </p>
        </Card>
      ) : (
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          {requests.map((request) => {
            const draft = reviewDrafts[request.id] ?? { status: 'APPROVED', resolution: '' }
            const student = firstRelation(request.student)
            const studentName = firstRelation(student?.user)?.full_name
            return (
              <Card key={request.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{humanizeType(request.request_type)}</h3>
                      <Badge variant={STATUS_VARIANTS[request.status] ?? 'secondary'} className="whitespace-nowrap">{request.status}</Badge>
                    </div>
                    {isStaff && studentName && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {studentName}{student?.student_id_number ? ` · ${student.student_id_number}` : ''}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">Submitted {formatDateTime(request.created_at)}</p>
                  </div>
                </div>

                <p className="mt-3 whitespace-pre-wrap text-[13px] leading-6 text-slate-700 dark:text-slate-300">{request.description}</p>

                {request.resolution && (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Resolution</p>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-slate-700 dark:text-slate-300">{request.resolution}</p>
                  </div>
                )}

                {isStaff && request.status === 'PENDING' && (
                  <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Review request</p>
                    <div className="space-y-2">
                      <Select aria-label="Decision" value={draft.status} onChange={(event) => setReviewDrafts((current) => ({ ...current, [request.id]: { ...draft, status: event.target.value } }))}>
                        <option value="APPROVED">Approve</option>
                        <option value="REJECTED">Reject</option>
                        <option value="COMPLETED">Complete</option>
                      </Select>
                      <Textarea aria-label="Resolution notes" value={draft.resolution} onChange={(event) => setReviewDrafts((current) => ({ ...current, [request.id]: { ...draft, resolution: event.target.value } }))} placeholder="Resolution notes" rows={2} />
                      <Button disabled={saving} onClick={() => void review(request.id)} className="bg-emerald-800 text-white hover:bg-emerald-900">{saving ? 'Saving…' : 'Record decision'}</Button>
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
