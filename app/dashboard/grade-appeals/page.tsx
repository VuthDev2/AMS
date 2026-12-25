'use client'

import { FormEvent, useEffect, useState } from 'react'
import { createClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { firstRelation, type Relationship } from '@/lib/neon/relations'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Spinner } from '@/components/ui/spinner'
import { AcademicHeader } from '@/components/ui/academic-header'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { CheckCircle2, Clock, Scale, XCircle } from 'lucide-react'

interface GradeOption {
  id: string
  score: number
  max_score: number
  letter_grade: string | null
  course: Relationship<{ course_code: string; course_name: string }>
}

interface Appeal {
  id: string
  reason: string
  status: string
  resolution: string | null
  created_at: string
  grade: Relationship<{ score: number; max_score: number; letter_grade: string | null; class_id: string; classes: Relationship<{ course_code: string; course_name: string }> }>
  student: Relationship<{ student_id_number: string | null; user: Relationship<{ full_name: string }> }>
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

function statusVariant(status: string): 'warning' | 'success' | 'destructive' | 'secondary' {
  switch (status.toUpperCase()) {
    case 'PENDING': return 'warning'
    case 'APPROVED': return 'success'
    case 'REJECTED': return 'destructive'
    default: return 'secondary'
  }
}

export default function GradeAppealsPage() {
  const [role, setRole] = useState('')
  const [userId, setUserId] = useState('')
  const [studentId, setStudentId] = useState('')
  const [grades, setGrades] = useState<GradeOption[]>([])
  const [appeals, setAppeals] = useState<Appeal[]>([])
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [form, setForm] = useState({ grade_id: '', reason: '' })
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { status: string; resolution: string }>>({})

  const isReviewer = ['ADMIN', 'STAFF', 'HOD', 'LECTURER'].includes(role)

  const load = async () => {
    setError(null)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setError('Sign in to view grade appeals.'); setLoading(false); return }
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
      if (student) {
        setStudentId(student.id)
        const { data: gradeData } = await supabase.from('course_grades').select('id, score, max_score, letter_grade, course:classes(course_code, course_name)').eq('student_id', student.id)
        setGrades((gradeData as GradeOption[]) ?? [])
      }
      if (student) {
        const { data: appealData } = await supabase.from('grade_appeals').select('id, reason, status, resolution, created_at, grade:course_grades(score, max_score, letter_grade, class_id, classes:classes(course_code, course_name)), student:students(student_id_number, user:users(full_name))').eq('student_id', student.id)
        setAppeals((appealData as Appeal[]) ?? [])
      } else {
        setAppeals([])
      }
    } else {
      const { data: appealData } = await supabase.from('grade_appeals').select('id, reason, status, resolution, created_at, grade:course_grades(score, max_score, letter_grade, class_id, classes:classes(course_code, course_name)), student:students(student_id_number, user:users(full_name))').order('created_at', { ascending: false })
      setAppeals((appealData as Appeal[]) ?? [])
    }
    setLoading(false)
  }

  useEffect(() => { void load() }, [])

  const submitAppeal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!studentId || !form.grade_id || !form.reason.trim()) return
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: insertError } = await supabase.from('grade_appeals').insert({
      grade_id: form.grade_id,
      student_id: studentId,
      reason: form.reason.trim(),
    })
    if (insertError) setError(insertError.message)
    else {
      setForm({ grade_id: '', reason: '' })
      setMessage('Appeal submitted.')
      await load()
    }
    setSaving(false)
  }

  const reviewAppeal = async (appealId: string) => {
    const draft = reviewDrafts[appealId] ?? { status: 'APPROVED', resolution: '' }
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: updateError } = await supabase.from('grade_appeals').update({
      status: draft.status,
      resolution: draft.resolution.trim() || null,
      reviewed_by: userId,
      reviewed_at: new Date().toISOString(),
    }).eq('id', appealId)
    if (updateError) setError(updateError.message)
    else {
      setMessage('Appeal reviewed.')
      await load()
    }
    setSaving(false)
  }

  const pending = appeals.filter((appeal) => appeal.status.toUpperCase() === 'PENDING').length
  const approved = appeals.filter((appeal) => appeal.status.toUpperCase() === 'APPROVED').length
  const rejected = appeals.filter((appeal) => appeal.status.toUpperCase() === 'REJECTED').length
  const statCards = [
    { label: 'Total appeals', value: appeals.length, helper: role === 'STUDENT' ? 'Submitted on your record' : 'Across all students', icon: Scale },
    { label: 'Pending review', value: pending, helper: 'Awaiting a decision', icon: Clock },
    { label: 'Approved', value: approved, helper: 'Resolved in your favour', icon: CheckCircle2 },
    { label: 'Rejected', value: rejected, helper: 'Upheld original grade', icon: XCircle },
  ]

  if (loading) return <div className="w-full px-4 py-5 text-gray-600 sm:p-8 dark:text-slate-400"><Spinner className="mr-2 inline-block align-middle" /> Loading grade appeals…</div>

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Grade Appeals</LocalizedText>}
        description={role === 'STUDENT' ? 'Submit an appeal against a published grade and track its review.' : 'Review and resolve grade appeal requests submitted by students.'}
      />

      {error && <Alert variant="destructive" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertDescription>{error}</AlertDescription></Alert>}
      {message && <Alert variant="success" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800"><AlertDescription>{message}</AlertDescription></Alert>}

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
              <p className="mt-3 truncate text-2xl font-semibold leading-none sm:text-[1.75rem] tracking-tight text-slate-900 dark:text-slate-100">{stat.value}</p>
              <p className="mt-1.5 text-[11px] leading-4 sm:mt-2 sm:text-xs sm:leading-5 text-slate-500 dark:text-slate-400">{stat.helper}</p>
            </Card>
          )
        })}
      </div>

      {role === 'STUDENT' && (
        <Card className="mt-4 sm:mt-6 p-4 sm:p-6">
          <div className="mb-4 flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Scale className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Submit appeal</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Select a published grade and explain your case.</p>
            </div>
          </div>
          <form onSubmit={submitAppeal} className="space-y-3">
            <Select required value={form.grade_id} onChange={(e) => setForm({ ...form, grade_id: e.target.value })} className="w-full rounded-lg border border-gray-300 dark:border-slate-700 px-3 py-2">
              <option value="">Select grade</option>
              {grades.map((grade) => {
                const course = firstRelation(grade.course)
                return <option key={grade.id} value={grade.id}>{course?.course_code} · {grade.score}/{grade.max_score} {grade.letter_grade ? `(${grade.letter_grade})` : ''}</option>
              })}
            </Select>
            <Textarea required maxLength={1000} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Reason for appeal" rows={4} className="w-full rounded-lg border border-gray-300 dark:border-slate-700 px-3 py-2" />
            <Button disabled={saving || grades.length === 0} className="bg-green-700 text-white hover:bg-green-800">{saving ? 'Submitting…' : 'Submit appeal'}</Button>
          </form>
        </Card>
      )}

      <div className="mt-4 sm:mt-6 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{role === 'STUDENT' ? 'Your appeals' : 'Appeal queue'}</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{appeals.length} {appeals.length === 1 ? 'appeal' : 'appeals'} on record</p>
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {appeals.length === 0 ? <EmptyState title="No appeals found." /> : appeals.map((appeal) => {
          const grade = firstRelation(appeal.grade)
          const course = firstRelation(grade?.classes)
          const student = firstRelation(appeal.student)
          const draft = reviewDrafts[appeal.id] ?? { status: 'APPROVED', resolution: '' }
          return (
            <Card key={appeal.id} className="p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="font-semibold text-gray-900 dark:text-slate-100">{course?.course_code} · {course?.course_name}</p>
                  <p className="text-sm text-gray-600 dark:text-slate-400">Student: {firstRelation(student?.user)?.full_name || 'Student'} {student?.student_id_number ? `(${student.student_id_number})` : ''}</p>
                  <p className="text-sm text-gray-600 dark:text-slate-400">Grade: {grade?.score}/{grade?.max_score} {grade?.letter_grade ? `· ${grade.letter_grade}` : ''}</p>
                  <p className="mt-2 text-sm text-gray-700 dark:text-slate-200">{appeal.reason}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge variant={statusVariant(appeal.status)}>{appeal.status}</Badge>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">{new Date(appeal.created_at).toLocaleString()}</span>
                  </div>
                  {appeal.resolution && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">Resolution: {appeal.resolution}</p>}
                </div>
                {isReviewer && appeal.status === 'PENDING' && (
                  <div className="space-y-2 sm:w-64">
                    <Select value={draft.status} onChange={(e) => setReviewDrafts((current) => ({ ...current, [appeal.id]: { ...draft, status: e.target.value } }))} className="w-full rounded-lg border border-gray-300 dark:border-slate-700 px-3 py-2 text-sm">
                      <option value="APPROVED">Approve</option>
                      <option value="REJECTED">Reject</option>
                    </Select>
                    <Textarea value={draft.resolution} onChange={(e) => setReviewDrafts((current) => ({ ...current, [appeal.id]: { ...draft, resolution: e.target.value } }))} placeholder="Resolution notes" rows={2} className="w-full rounded-lg border border-gray-300 dark:border-slate-700 px-3 py-2 text-sm" />
                    <Button disabled={saving} onClick={() => void reviewAppeal(appeal.id)} className="w-full bg-green-700 text-white hover:bg-green-800">{saving ? 'Saving…' : 'Review'}</Button>
                  </div>
                )}
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
