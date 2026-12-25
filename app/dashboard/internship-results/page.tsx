'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Check, ClipboardList, GraduationCap, Pencil, Plus, Save } from 'lucide-react'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { LocalizedText } from '@/components/providers/app-preferences'
import { createClient } from '@/lib/neon/client'
import { firstRelation, type Relationship } from '@/lib/neon/relations'

const STAFF_ROLES = ['ADMIN', 'STAFF', 'HOD']

interface StudentSummary {
  id: string
  student_id_number: string | null
  program: string | null
  user: Relationship<{ full_name: string; email: string }>
}

interface InternshipResult {
  id: string
  student_id: string
  internship_title: string
  organization: string
  term: string | null
  score: number
  letter_grade: string | null
  feedback: string | null
  evaluated_on: string
  status: 'DRAFT' | 'PUBLISHED'
  updated_at: string
  student?: Relationship<StudentSummary>
}

interface ResultDraft {
  student_id: string
  internship_title: string
  organization: string
  term: string
  score: string
  letter_grade: string
  feedback: string
  evaluated_on: string
}

const emptyDraft: ResultDraft = {
  student_id: '',
  internship_title: '',
  organization: '',
  term: '',
  score: '',
  letter_grade: '',
  feedback: '',
  evaluated_on: new Date().toISOString().slice(0, 10),
}

function percentageClass(score: number) {
  if (score >= 80) return 'text-emerald-800 dark:text-emerald-300'
  if (score >= 60) return 'text-amber-700 dark:text-amber-300'
  return 'text-rose-700 dark:text-rose-300'
}

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export default function InternshipResultsPage() {
  const [role, setRole] = useState('')
  const [userId, setUserId] = useState('')
  const [students, setStudents] = useState<StudentSummary[]>([])
  const [results, setResults] = useState<InternshipResult[]>([])
  const [draft, setDraft] = useState<ResultDraft>(emptyDraft)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    const supabase = createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    setError(null)
    if (authError || !user) {
      setError(authError?.message ?? 'Sign in to view internship results.')
      setLoading(false)
      return
    }
    setUserId(user.id)

    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single()
    if (profileError || !profile) {
      setError(profileError?.message ?? 'Your user profile could not be found.')
      setLoading(false)
      return
    }
    setRole(profile.role)

    if (!STAFF_ROLES.includes(profile.role)) {
      setError('Internship evaluations are available to authorized staff only. Students can view published results on the Grades page.')
      setLoading(false)
      return
    }

    const [studentResult, internshipResult] = await Promise.all([
      supabase
        .from('students')
        .select('id, student_id_number, program, user:users(full_name, email)')
        .order('student_id_number')
        .limit(1000),
      supabase
        .from('internship_results')
        .select('id, student_id, internship_title, organization, term, score, letter_grade, feedback, evaluated_on, status, updated_at, student:students(id, student_id_number, program, user:users(full_name, email))')
        .order('updated_at', { ascending: false }),
    ])
    if (studentResult.error || internshipResult.error) {
      setError(studentResult.error?.message ?? internshipResult.error?.message ?? 'Could not load internship results.')
    } else {
      const studentRows = (studentResult.data as StudentSummary[]) ?? []
      setStudents(studentRows)
      setResults((internshipResult.data as InternshipResult[]) ?? [])
      setDraft((current) => ({ ...current, student_id: current.student_id || studentRows[0]?.id || '' }))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const publishedResults = useMemo(() => results.filter((result) => result.status === 'PUBLISHED'), [results])
  const draftResults = useMemo(() => results.filter((result) => result.status === 'DRAFT'), [results])
  const resetForm = () => {
    setEditingId(null)
    setDraft({ ...emptyDraft, student_id: students[0]?.id ?? '' })
  }

  const editResult = (result: InternshipResult) => {
    setEditingId(result.id)
    setDraft({
      student_id: result.student_id,
      internship_title: result.internship_title,
      organization: result.organization,
      term: result.term ?? '',
      score: String(result.score),
      letter_grade: result.letter_grade ?? '',
      feedback: result.feedback ?? '',
      evaluated_on: result.evaluated_on,
    })
    document.getElementById('internship-result-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const saveResult = async (status: InternshipResult['status'], event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault()
    const score = Number(draft.score)
    if (!draft.student_id || !draft.internship_title.trim() || !draft.organization.trim()
      || !Number.isFinite(score) || score < 0 || score > 100 || !draft.evaluated_on) {
      setError('Choose a student, enter the internship and organization, and provide a score from 0 to 100.')
      return
    }

    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const payload = {
      student_id: draft.student_id,
      internship_title: draft.internship_title.trim(),
      organization: draft.organization.trim(),
      term: draft.term.trim() || null,
      score,
      letter_grade: draft.letter_grade.trim() || null,
      feedback: draft.feedback.trim() || null,
      evaluated_on: draft.evaluated_on,
      status,
      evaluated_by: userId,
      updated_at: new Date().toISOString(),
    }
    const result = editingId
      ? await supabase.from('internship_results').update(payload).eq('id', editingId)
      : await supabase.from('internship_results').insert(payload)
    if (result.error) {
      setError(result.error.message)
      setSaving(false)
      return
    }

    setMessage(status === 'PUBLISHED'
      ? 'Internship result published and visible to the student.'
      : 'Internship result saved as a draft. The student cannot see it yet.')
    resetForm()
    await loadData()
    setSaving(false)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 px-4 py-12 text-sm text-slate-600 dark:text-slate-400">
        <Spinner /> Loading internship results…
      </div>
    )
  }

  if (!STAFF_ROLES.includes(role)) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <AcademicHeader
          eyebrow="Access restricted"
          title={<LocalizedText>Internship evaluations</LocalizedText>}
          description="This workspace is for authorized staff. Students can view published results on the Grades page."
        />
        {error && <Alert variant="destructive" className="mt-5"><AlertDescription>{error}</AlertDescription></Alert>}
      </div>
    )
  }

  const resultRows = results.map((result) => ({
    result,
    student: firstRelation(result.student),
  }))

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        eyebrow="Student outcomes"
        title={<LocalizedText>Internship results</LocalizedText>}
        description="Record internship evaluations, save drafts, and publish confirmed results to students."
        actions={
          <Button type="button" variant="outline" onClick={() => document.getElementById('internship-result-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            <Plus aria-hidden="true" /> Add evaluation
          </Button>
        }
      />

      {error && <Alert variant="destructive" className="mb-4"><AlertDescription>{error}</AlertDescription></Alert>}
      {message && <Alert variant="success" className="mb-4"><AlertDescription>{message}</AlertDescription></Alert>}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          { label: 'Students', value: students.length, icon: GraduationCap },
          { label: 'Published', value: publishedResults.length, icon: Check },
          { label: 'Drafts', value: draftResults.length, icon: ClipboardList },
        ].map((stat) => {
          const Icon = stat.icon
          return (
            <Card key={stat.label} className="flex items-center gap-3 p-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Icon aria-hidden="true" className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</p>
                <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">{stat.value}</p>
              </div>
            </Card>
          )
        })}
      </div>

      <Card id="internship-result-form" className="scroll-mt-24 p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Pencil aria-hidden="true" className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{editingId ? 'Edit evaluation' : 'New evaluation'}</h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Drafts are private. Publishing makes the result visible in the student portal.</p>
          </div>
        </div>

        <form
          className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
          onSubmit={(event) => void saveResult('PUBLISHED', event)}
        >
          <div className="sm:col-span-2">
            <Label htmlFor="internship-student" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Student</Label>
            <Select id="internship-student" required value={draft.student_id} disabled={students.length === 0} onChange={(event) => setDraft({ ...draft, student_id: event.target.value })}>
              <option value="">Select a student</option>
              {students.map((student) => {
                const user = firstRelation(student.user)
                return (
                  <option key={student.id} value={student.id}>
                    {student.student_id_number || 'No ID'} · {user?.full_name || user?.email || 'Student'}
                  </option>
                )
              })}
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="internship-title" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Internship / placement</Label>
            <Input id="internship-title" required maxLength={120} value={draft.internship_title} onChange={(event) => setDraft({ ...draft, internship_title: event.target.value })} placeholder="e.g. Software Engineering Internship" />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="internship-organization" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Organization</Label>
            <Input id="internship-organization" required maxLength={160} value={draft.organization} onChange={(event) => setDraft({ ...draft, organization: event.target.value })} placeholder="Company or host organization" />
          </div>
          <div>
            <Label htmlFor="internship-term" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Term (optional)</Label>
            <Input id="internship-term" maxLength={60} value={draft.term} onChange={(event) => setDraft({ ...draft, term: event.target.value })} placeholder="e.g. Fall 2026" />
          </div>
          <div>
            <Label htmlFor="internship-date" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Evaluation date</Label>
            <Input id="internship-date" required type="date" value={draft.evaluated_on} onChange={(event) => setDraft({ ...draft, evaluated_on: event.target.value })} />
          </div>
          <div>
            <Label htmlFor="internship-score" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Score (out of 100)</Label>
            <Input id="internship-score" required type="number" min="0" max="100" step="0.01" value={draft.score} onChange={(event) => setDraft({ ...draft, score: event.target.value })} placeholder="e.g. 85" />
          </div>
          <div>
            <Label htmlFor="internship-grade" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Grade (optional)</Label>
            <Input id="internship-grade" maxLength={12} value={draft.letter_grade} onChange={(event) => setDraft({ ...draft, letter_grade: event.target.value })} placeholder="e.g. A" />
          </div>
          <div className="sm:col-span-2 xl:col-span-4">
            <Label htmlFor="internship-feedback" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Feedback (optional)</Label>
            <Textarea id="internship-feedback" maxLength={2000} rows={3} value={draft.feedback} onChange={(event) => setDraft({ ...draft, feedback: event.target.value })} placeholder="Share constructive feedback with the student." />
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-4">
            <Button type="button" variant="outline" disabled={saving || students.length === 0} onClick={() => void saveResult('DRAFT')}>
              <Save aria-hidden="true" /> {saving ? 'Saving…' : 'Save draft'}
            </Button>
            <Button type="submit" disabled={saving || students.length === 0}>
              <Check aria-hidden="true" /> {saving ? 'Saving…' : 'Publish result'}
            </Button>
            {editingId && <Button type="button" variant="ghost" disabled={saving} onClick={resetForm}>Cancel</Button>}
          </div>
        </form>
        {students.length === 0 && (
          <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            No student records are available. Add or import student records before entering internship results.
          </p>
        )}
      </Card>

      <div className="mb-3 mt-6">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Evaluation records</h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{results.length} {results.length === 1 ? 'result' : 'results'} · Draft results are not visible to students</p>
      </div>
      {resultRows.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">No internship evaluations yet</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Create a draft or publish the first student result above.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {resultRows.map(({ result, student }) => {
            const studentUser = firstRelation(student?.user)
            return (
              <Card key={result.id} className="p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-slate-900 dark:text-slate-100">{result.internship_title}</h3>
                      <Badge variant={result.status === 'PUBLISHED' ? 'success' : 'warning'}>
                        {result.status === 'PUBLISHED' ? 'Published' : 'Draft'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      {studentUser?.full_name || 'Student'} · {student?.student_id_number || 'No student ID'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {result.organization}{result.term ? ` · ${result.term}` : ''} · Evaluated {formatDate(result.evaluated_on)}
                    </p>
                    {result.feedback && <p className="mt-2 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">{result.feedback}</p>}
                  </div>
                  <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                    <div className="text-right">
                      <p className={`text-lg font-semibold tabular-nums ${percentageClass(Number(result.score))}`}>{Number(result.score).toFixed(1)}%</p>
                      {result.letter_grade && <p className="text-xs text-slate-500 dark:text-slate-400">Grade {result.letter_grade}</p>}
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => editResult(result)}>
                      <Pencil aria-hidden="true" /> Edit
                    </Button>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
