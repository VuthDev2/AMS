'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { LocalizedText } from '@/components/providers/app-preferences'
import { firstRelation, type Relationship } from '@/lib/supabase/relations'

type GraduationStatus = 'IN_CLEARANCE' | 'APPROVED' | 'CONFERRED' | 'HOLD'
type HonorsLevel = 'NONE' | 'CUM_LAUDE' | 'MAGNA_CUM_LAUDE' | 'SUMMA_CUM_LAUDE'

interface GraduationRecordRow {
  id: string
  student_id: string
  target_term: string | null
  required_credits: number
  earned_credits: number
  cgpa: number
  academic_cleared: boolean
  finance_cleared: boolean
  library_cleared: boolean
  registrar_cleared: boolean
  status: GraduationStatus
  honors: HonorsLevel
  certificate_code: string | null
  conferred_on: string | null
  remarks: string | null
  student?: Relationship<{
    id: string
    student_id_number: string
    program: string | null
    user?: Relationship<{ full_name: string; email?: string | null }>
  }>
}

const STAFF_ROLES = ['ADMIN', 'STAFF', 'HOD']
const STATUS_OPTIONS: GraduationStatus[] = ['IN_CLEARANCE', 'APPROVED', 'CONFERRED', 'HOLD']

function statusVariant(status: GraduationStatus) {
  if (status === 'CONFERRED' || status === 'APPROVED') return 'success'
  if (status === 'HOLD') return 'destructive'
  return 'warning'
}

function honorsLabel(honors: HonorsLevel) {
  if (honors === 'SUMMA_CUM_LAUDE') return 'Summa Cum Laude'
  if (honors === 'MAGNA_CUM_LAUDE') return 'Magna Cum Laude'
  if (honors === 'CUM_LAUDE') return 'Cum Laude'
  return 'Standard'
}

function computeHonors(cgpa: number): HonorsLevel {
  if (cgpa >= 3.85) return 'SUMMA_CUM_LAUDE'
  if (cgpa >= 3.65) return 'MAGNA_CUM_LAUDE'
  if (cgpa >= 3.5) return 'CUM_LAUDE'
  return 'NONE'
}

function generateCertificateCode() {
  const year = new Date().getFullYear()
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase()
  return `KIT-GRAD-${year}-${rand}`
}

export default function GraduationPage() {
  const [role, setRole] = useState('')
  const [userId, setUserId] = useState('')
  const [records, setRecords] = useState<GraduationRecordRow[]>([])
  const [filterStatus, setFilterStatus] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [certificatePreview, setCertificatePreview] = useState<GraduationRecordRow | null>(null)
  const [loading, setLoading] = useState(true)
  const [evaluating, setEvaluating] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const canManage = STAFF_ROLES.includes(role)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setLoading(false)
      return
    }
    setUserId(user.id)

    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
    setRole(profile?.role || '')

    const { data, error: fetchError } = await supabase
      .from('graduation_records')
      .select('id, student_id, target_term, required_credits, earned_credits, cgpa, academic_cleared, finance_cleared, library_cleared, registrar_cleared, status, honors, certificate_code, conferred_on, remarks, student:students(id, student_id_number, program, user:users(full_name, email))')
      .order('updated_at', { ascending: false })

    if (fetchError) {
      setError(`Could not load graduation records (${fetchError.message}). Make sure migration 0028_graduation_management.sql has been applied.`)
    } else {
      setRecords((data as GraduationRecordRow[]) || [])
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const evaluateCohort = async () => {
    if (!canManage) return
    setEvaluating(true)
    setError('')
    setMessage('')
    const supabase = createClient()

    const [studentsRes, gradesRes, invoicesRes] = await Promise.all([
      supabase.from('students').select('id, student_id_number, program'),
      supabase.from('course_grades').select('student_id, score, max_score, course:classes(credits)'),
      supabase.from('fee_invoices').select('student_id, amount, payments:fee_payments(amount)'),
    ])

    if (studentsRes.error) {
      setError(studentsRes.error.message)
      setEvaluating(false)
      return
    }

    const creditsByStudent = new Map<string, { credits: number; points: number }>()
    for (const row of (gradesRes.data || []) as Array<{
      student_id: string
      score: number
      max_score: number
      course?: Relationship<{ credits?: number | null }>
    }>) {
      const pct = Number(row.max_score) > 0 ? (Number(row.score) / Number(row.max_score)) * 100 : 0
      if (pct >= 60) {
        const c = Number(firstRelation(row.course)?.credits ?? 3)
        const gp = pct >= 90 ? 4 : pct >= 80 ? 3 : pct >= 70 ? 2 : 1
        const prev = creditsByStudent.get(row.student_id) || { credits: 0, points: 0 }
        creditsByStudent.set(row.student_id, { credits: prev.credits + c, points: prev.points + gp * c })
      }
    }

    const balanceByStudent = new Map<string, number>()
    for (const inv of (invoicesRes.data || []) as Array<{
      student_id: string
      amount: number
      payments?: Array<{ amount: number }> | null
    }>) {
      const paid = (inv.payments || []).reduce((sum, p) => sum + Number(p.amount || 0), 0)
      const remaining = Number(inv.amount || 0) - paid
      balanceByStudent.set(inv.student_id, (balanceByStudent.get(inv.student_id) || 0) + remaining)
    }

    const existingMap = new Map(records.map((r) => [r.student_id, r]))
    const upserts = ((studentsRes.data || []) as Array<{ id: string }>).map((s) => {
      const stats = creditsByStudent.get(s.id) || { credits: 0, points: 0 }
      const cgpa = stats.credits > 0 ? Number((stats.points / stats.credits).toFixed(2)) : 0
      const unpaid = balanceByStudent.get(s.id) || 0
      const existing = existingMap.get(s.id)
      const requiredCredits = existing?.required_credits ?? 120
      return {
        student_id: s.id,
        required_credits: requiredCredits,
        earned_credits: stats.credits,
        cgpa,
        academic_cleared: stats.credits >= requiredCredits && cgpa >= 2.0,
        finance_cleared: unpaid <= 0,
        library_cleared: existing?.library_cleared ?? false,
        registrar_cleared: existing?.registrar_cleared ?? false,
        status: existing?.status ?? 'IN_CLEARANCE',
        honors: computeHonors(cgpa),
        reviewed_by: userId || null,
      }
    })

    if (upserts.length === 0) {
      setMessage('No student records found to evaluate.')
      setEvaluating(false)
      return
    }

    const { error: upsertError } = await supabase
      .from('graduation_records')
      .upsert(upserts, { onConflict: 'student_id' })

    if (upsertError) setError(upsertError.message)
    else {
      setMessage(`Evaluated credit completion and fee clearance for ${upserts.length} student(s).`)
      await loadData()
    }
    setEvaluating(false)
  }

  const updateRecord = async (
    record: GraduationRecordRow,
    patch: Partial<
      Pick<
        GraduationRecordRow,
        | 'academic_cleared'
        | 'finance_cleared'
        | 'library_cleared'
        | 'registrar_cleared'
        | 'status'
        | 'certificate_code'
        | 'conferred_on'
      >
    >,
  ) => {
    if (!canManage) return
    setError('')
    const nextPatch = { ...patch, reviewed_by: userId || null }
    if (patch.status === 'CONFERRED') {
      if (!record.certificate_code) nextPatch.certificate_code = generateCertificateCode()
      if (!record.conferred_on) nextPatch.conferred_on = new Date().toISOString().slice(0, 10)
    }

    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('graduation_records')
      .update(nextPatch)
      .eq('id', record.id)

    if (updateError) setError(updateError.message)
    else {
      setRecords((prev) => prev.map((r) => (r.id === record.id ? { ...r, ...nextPatch } : r)))
    }
  }

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return records.filter((r) => {
      if (filterStatus !== 'ALL' && r.status !== filterStatus) return false
      if (!q) return true
      const s = firstRelation(r.student)
      const u = firstRelation(s?.user)
      return (
        (u?.full_name || '').toLowerCase().includes(q) ||
        (s?.student_id_number || '').toLowerCase().includes(q) ||
        (s?.program || '').toLowerCase().includes(q)
      )
    })
  }, [filterStatus, records, searchQuery])

  const summaryStats = useMemo(() => {
    const total = records.length
    const approved = records.filter((r) => r.status === 'APPROVED').length
    const conferred = records.filter((r) => r.status === 'CONFERRED').length
    const allCleared = records.filter(
      (r) => r.academic_cleared && r.finance_cleared && r.library_cleared && r.registrar_cleared,
    ).length
    return [
      { label: 'Candidates', value: String(total), helper: 'Tracked graduation records', icon: GraduationCap },
      { label: 'Fully Cleared', value: String(allCleared), helper: '4/4 offices cleared', icon: ClipboardCheck },
      { label: 'Approved', value: String(approved), helper: 'Ready for conferral', icon: ShieldCheck },
      { label: 'Conferred', value: String(conferred), helper: 'Graduated & certified', icon: Award },
    ]
  }, [records])

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner />
      </div>
    )
  }

  // Student personal tracker
  if (!canManage) {
    const myRecord = records[0] || null
    const pct = myRecord ? Math.min(100, Math.round((myRecord.earned_credits / myRecord.required_credits) * 100)) : 0
    return (
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6 lg:p-8">
        <AcademicHeader
          eyebrow="Graduation & Clearance"
          title={<LocalizedText>Graduation Eligibility & Clearance</LocalizedText>}
          description="Track your credit completion, multi-office clearance checklist, and graduation certificate status."
        />

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {!myRecord ? (
          <Card className="p-6">
            <EmptyState
              icon={<GraduationCap className="h-6 w-6" />}
              title="No graduation clearance record yet"
              description="Your graduation eligibility and clearance checklist will appear here once evaluated by the Registrar."
            />
          </Card>
        ) : (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <Card className="p-5">
                <p className="text-xs font-medium text-slate-500">Credits Completed</p>
                <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">
                  {myRecord.earned_credits} / {myRecord.required_credits}
                </p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-[#17634e]" style={{ width: `${pct}%` }} />
                </div>
              </Card>

              <Card className="p-5">
                <p className="text-xs font-medium text-slate-500">Cumulative GPA & Honors</p>
                <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{myRecord.cgpa.toFixed(2)}</p>
                <p className="mt-1 text-xs font-medium text-[#17634e] dark:text-emerald-400">{honorsLabel(myRecord.honors)}</p>
              </Card>

              <Card className="p-5">
                <p className="text-xs font-medium text-slate-500">Clearance Status</p>
                <div className="mt-2">
                  <Badge variant={statusVariant(myRecord.status)}>{myRecord.status}</Badge>
                </div>
                {myRecord.certificate_code && (
                  <p className="mt-2 font-mono text-xs text-slate-600 dark:text-slate-300">
                    Cert: {myRecord.certificate_code}
                  </p>
                )}
              </Card>
            </div>

            <Card className="p-6">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">4-Office Clearance Checklist</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Academic Office', ok: myRecord.academic_cleared, desc: 'Credits & minimum CGPA' },
                  { label: 'Finance Office', ok: myRecord.finance_cleared, desc: 'Tuition & fee balance' },
                  { label: 'Library', ok: myRecord.library_cleared, desc: 'Books & equipment return' },
                  { label: 'Registrar', ok: myRecord.registrar_cleared, desc: 'Final record sign-off' },
                ].map((step) => (
                  <div
                    key={step.label}
                    className={`rounded-xl border p-4 ${
                      step.ok
                        ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30'
                        : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{step.label}</span>
                      <CheckCircle2 className={`h-4 w-4 ${step.ok ? 'text-emerald-600' : 'text-slate-300'}`} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{step.desc}</p>
                    <p className="mt-2 text-xs font-semibold">{step.ok ? 'Cleared' : 'Pending'}</p>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 p-4 sm:p-6 lg:p-8">
      <AcademicHeader
        eyebrow="Registrar & Graduation"
        title={<LocalizedText>Graduation Management</LocalizedText>}
        description="Verify credit completion, track 4-office graduation clearance, approve graduates, and issue certificates."
        actions={
          <Button
            type="button"
            disabled={evaluating}
            onClick={() => void evaluateCohort()}
            className="gap-2 bg-[#17634e] text-white hover:bg-[#124d3d]"
          >
            <RefreshCw className={`h-4 w-4 ${evaluating ? 'animate-spin' : ''}`} />
            {evaluating ? 'Evaluating…' : 'Evaluate & Sync Candidates'}
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {summaryStats.map((stat) => {
          const Icon = stat.icon
          return (
            <Card key={stat.label} className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
                <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">{stat.value}</p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{stat.helper}</p>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e8f1ec] text-[#17634e] dark:bg-emerald-950/60 dark:text-emerald-300">
                <Icon className="h-5 w-5" />
              </span>
            </Card>
          )
        })}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}

      {certificatePreview && (
        <Card className="border-2 border-[#d8b74c] bg-white p-8 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-4 print:hidden">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#9b7b16]">
              <Sparkles className="h-4 w-4" />
              Graduation Certificate Preview
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" onClick={() => window.print()} className="gap-1.5 bg-[#17634e] text-white">
                <Printer className="h-4 w-4" />
                Print Certificate
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setCertificatePreview(null)}>
                Close
              </Button>
            </div>
          </div>
          <div className="mt-6 border border-[#e1e8e3] p-8 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#17634e]">
              Kirirom Institute of Technology
            </p>
            <h3 className="mt-3 text-2xl font-bold text-slate-900 dark:text-white">Certificate of Graduation</h3>
            <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">This certifies that</p>
            <p className="mt-2 text-2xl font-extrabold text-[#12392e] dark:text-emerald-300">
              {firstRelation(firstRelation(certificatePreview.student)?.user)?.full_name || 'Graduate'}
            </p>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              has fulfilled all academic and institutional requirements for{' '}
              <strong>{firstRelation(certificatePreview.student)?.program || 'Bachelor Degree'}</strong>
              {certificatePreview.honors !== 'NONE' ? ` (${honorsLabel(certificatePreview.honors)})` : ''}.
            </p>
            <p className="mt-6 font-mono text-xs text-slate-500">
              Certificate Code: {certificatePreview.certificate_code || 'PENDING'} · Conferred: {certificatePreview.conferred_on || '—'}
            </p>
          </div>
        </Card>
      )}

      <Card className="p-5 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Clearance & Conferral Roster</h2>
            <p className="text-xs text-slate-500">Toggle office clearances or confer graduation to generate certificate codes.</p>
          </div>
          <div className="flex items-center gap-2">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student or program…"
              className="h-9 w-52 text-xs"
            />
            <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="h-9 w-36 text-xs">
              <option value="ALL">All Statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="h-6 w-6" />}
            title="No graduation records found"
            description='Click "Evaluate & Sync Candidates" to compute credits, CGPA, and fee clearance for your students.'
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#e1e8e3] text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800">
                  <th className="py-3 pr-3">Student</th>
                  <th className="py-3 pr-3">Credits</th>
                  <th className="py-3 pr-3">CGPA / Honors</th>
                  <th className="py-3 pr-3">Academic</th>
                  <th className="py-3 pr-3">Finance</th>
                  <th className="py-3 pr-3">Library</th>
                  <th className="py-3 pr-3">Registrar</th>
                  <th className="py-3 pr-3">Status</th>
                  <th className="py-3">Certificate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRecords.map((rec) => {
                  const s = firstRelation(rec.student)
                  const u = firstRelation(s?.user)
                  return (
                    <tr key={rec.id}>
                      <td className="py-3 pr-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{u?.full_name || 'Student'}</p>
                        <p className="text-xs text-slate-500">{s?.student_id_number || '—'} · {s?.program || 'Undeclared'}</p>
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs">
                        {rec.earned_credits} / {rec.required_credits}
                      </td>
                      <td className="py-3 pr-3">
                        <span className="font-semibold">{rec.cgpa.toFixed(2)}</span>
                        {rec.honors !== 'NONE' && (
                          <span className="ml-1.5 text-[11px] font-medium text-[#9b7b16] dark:text-[#d8b74c]">
                            {honorsLabel(rec.honors)}
                          </span>
                        )}
                      </td>
                      {(
                        [
                          ['academic_cleared', 'Academic'],
                          ['finance_cleared', 'Finance'],
                          ['library_cleared', 'Library'],
                          ['registrar_cleared', 'Registrar'],
                        ] as const
                      ).map(([field, label]) => (
                        <td key={field} className="py-3 pr-3">
                          <button
                            type="button"
                            onClick={() => void updateRecord(rec, { [field]: !rec[field] })}
                            aria-label={`Toggle ${label} clearance`}
                            className={`rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                              rec[field]
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            {rec[field] ? 'Cleared' : 'Pending'}
                          </button>
                        </td>
                      ))}
                      <td className="py-3 pr-3">
                        <Select
                          value={rec.status}
                          onChange={(e) => void updateRecord(rec, { status: e.target.value as GraduationStatus })}
                          className="h-8 w-32 text-xs"
                          aria-label="Graduation status"
                        >
                          {STATUS_OPTIONS.map((sOpt) => (
                            <option key={sOpt} value={sOpt}>{sOpt}</option>
                          ))}
                        </Select>
                      </td>
                      <td className="py-3">
                        {rec.status === 'CONFERRED' ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setCertificatePreview(rec)}
                            className="h-8 gap-1.5 text-xs"
                          >
                            <Award className="h-3.5 w-3.5 text-[#9b7b16]" />
                            Certificate
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
