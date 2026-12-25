'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { BarChart3, Check, CheckCircle2, Clock, FileText, Search, X, XCircle } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { LocalizedText } from '@/components/providers/app-preferences'
import { ACADEMIC_FACULTIES, ALL_MAJORS, facultyForMajor } from '@/lib/students-import'

interface StudentApplication {
  id: string
  applicant_name: string
  email: string
  phone: string
  program: string
  entry_term: string
  previous_school: string | null
  personal_statement: string | null
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED'
  submitted_at: string
}

interface AcademicTerm {
  name: string
  starts_on: string
  ends_on: string
}

type ApplicationStatus = StudentApplication['status']

const STATUS_VARIANTS: Record<ApplicationStatus, 'warning' | 'success' | 'destructive'> = {
  PENDING: 'warning',
  ACCEPTED: 'success',
  REJECTED: 'destructive',
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatIsoDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  return `${date.getDate()} ${date.toLocaleDateString('en-US', { month: 'short' })} ${date.getFullYear()}`
}

function formatTermDates(term: AcademicTerm) {
  return `${formatIsoDate(term.starts_on)} – ${formatIsoDate(term.ends_on)}`
}

export default function AdmissionsPage() {
  const [applications, setApplications] = useState<StudentApplication[]>([])
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [forbidden, setForbidden] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'ALL' | ApplicationStatus>('ALL')
  const [programFilter, setProgramFilter] = useState('all')

  const loadApplications = useCallback(async () => {
    setError(null)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setForbidden(true)
      setLoading(false)
      return
    }

    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single()

    if (profileError || !profile) {
      setError(profileError?.message || 'Profile not found.')
      setLoading(false)
      return
    }
    if (!['ADMIN', 'STAFF', 'ADMISSION_STAFF', 'HOD'].includes(profile.role)) {
      setForbidden(true)
      setLoading(false)
      return
    }

    const [applicationsResult, termResult] = await Promise.all([
      supabase
        .from('student_applications')
        .select('id, applicant_name, email, phone, program, entry_term, previous_school, personal_statement, status, submitted_at')
        .order('submitted_at', { ascending: false }),
      supabase
        .from('academic_terms')
        .select('name, starts_on, ends_on')
        .eq('is_current', true)
        .maybeSingle(),
    ])

    if (applicationsResult.error) setError(applicationsResult.error.message)
    else setApplications((applicationsResult.data as StudentApplication[]) ?? [])
    if (termResult.data) setTerm(termResult.data as AcademicTerm)
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadApplications()
  }, [loadApplications])

  const review = async (application: StudentApplication, status: 'ACCEPTED' | 'REJECTED') => {
    setSavingId(application.id)
    setError(null)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setError('Your session has expired. Sign in again to review applications.')
      setSavingId(null)
      return
    }

    const { error: updateError } = await supabase
      .from('student_applications')
      .update({ status, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
      .eq('id', application.id)

    if (updateError) setError(updateError.message)
    else await loadApplications()
    setSavingId(null)
  }

  const summary = useMemo(() => ({
    total: applications.length,
    pending: applications.filter((application) => application.status === 'PENDING').length,
    accepted: applications.filter((application) => application.status === 'ACCEPTED').length,
    rejected: applications.filter((application) => application.status === 'REJECTED').length,
  }), [applications])

  const departmentRows = useMemo(() => {
    const departments = [...ACADEMIC_FACULTIES.map((faculty) => faculty.name), 'Other programs']
    const rows = new Map(departments.map((name) => [name, { name, total: 0, pending: 0, accepted: 0, rejected: 0 }]))
    applications.forEach((application) => {
      const department = facultyForMajor(application.program) || 'Other programs'
      const row = rows.get(department) ?? { name: department, total: 0, pending: 0, accepted: 0, rejected: 0 }
      row.total += 1
      if (application.status === 'PENDING') row.pending += 1
      if (application.status === 'ACCEPTED') row.accepted += 1
      if (application.status === 'REJECTED') row.rejected += 1
      rows.set(department, row)
    })
    return [...rows.values()].filter((row) => row.name !== 'Other programs' || row.total > 0)
  }, [applications])

  const maxDepartmentTotal = Math.max(1, ...departmentRows.map((row) => row.total))

  const programOptions = useMemo(() => {
    const declared = applications.map((application) => application.program).filter(Boolean)
    return [...new Set([...ALL_MAJORS, ...declared])].sort()
  }, [applications])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return applications.filter((application) => {
      if (statusFilter !== 'ALL' && application.status !== statusFilter) return false
      if (programFilter !== 'all' && application.program !== programFilter) return false
      if (!term) return true
      return [application.applicant_name, application.email, application.program, application.previous_school]
        .some((field) => field?.toLowerCase().includes(term))
    })
  }, [applications, programFilter, search, statusFilter])

  const hasFilters = search.trim() !== '' || statusFilter !== 'ALL' || programFilter !== 'all'
  const resetFilters = () => {
    setSearch('')
    setStatusFilter('ALL')
    setProgramFilter('all')
  }

  if (loading) {
    return <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8"><div className="flex items-center gap-2 py-10 text-sm text-slate-600 dark:text-slate-400"><Spinner /> Loading applications…</div></div>
  }
  if (forbidden) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <Card className="p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Admissions review is restricted</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">This workspace is available to staff, HODs, and administrators.</p>
        </Card>
      </div>
    )
  }

  const statCards = [
    { label: 'Applications', value: summary.total, helper: 'Across all intakes', icon: FileText },
    { label: 'Pending review', value: summary.pending, helper: 'Awaiting a decision', icon: Clock },
    { label: 'Accepted', value: summary.accepted, helper: 'Offers extended', icon: CheckCircle2 },
    { label: 'Rejected', value: summary.rejected, helper: 'Not admitted', icon: XCircle },
  ]

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Admissions</LocalizedText>}
        description="Review applications for the current intake and record admission decisions."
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

      <Card className="mt-5 p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <BarChart3 className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Applications by department</h2>
            <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-slate-400">Admission activity across the institute&apos;s academic departments.</p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="pb-2 pr-4 font-semibold">Department</th>
                <th className="px-2 pb-2 font-semibold sm:px-4">Applications</th>
                <th className="px-2 pb-2 font-semibold sm:px-4">Pending</th>
                <th className="hidden px-4 pb-2 font-semibold sm:table-cell">Accepted</th>
                <th className="hidden px-4 pb-2 font-semibold sm:table-cell">Rejected</th>
                <th className="hidden pb-2 pl-4 font-semibold sm:table-cell">Acceptance rate</th>
              </tr>
            </thead>
            <tbody>
              {departmentRows.map((row) => {
                const decided = row.accepted + row.rejected
                const acceptanceRate = decided > 0 ? Math.round((row.accepted / decided) * 100) : null
                return (
                  <tr key={row.name} className="border-b border-slate-50 last:border-0 dark:border-slate-800/60">
                    <td className="py-3 pr-4">
                      <p className="whitespace-nowrap font-medium text-slate-900 dark:text-slate-100">{row.name}</p>
                      <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 sm:w-32 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${row.name === 'Management' ? 'bg-teal-600' : row.name === 'Engineering' ? 'bg-emerald-700' : 'bg-slate-400'}`}
                          style={{ width: row.total === 0 ? '0%' : `${Math.max(4, (row.total / maxDepartmentTotal) * 100)}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-2 py-3 tabular-nums text-slate-700 sm:px-4 dark:text-slate-300">{row.total}</td>
                    <td className="px-2 py-3 tabular-nums text-slate-700 sm:px-4 dark:text-slate-300">{row.pending}</td>
                    <td className="hidden px-4 py-3 tabular-nums text-slate-700 sm:table-cell dark:text-slate-300">{row.accepted}</td>
                    <td className="hidden px-4 py-3 tabular-nums text-slate-700 sm:table-cell dark:text-slate-300">{row.rejected}</td>
                    <td className="hidden py-3 pl-4 tabular-nums text-slate-700 sm:table-cell dark:text-slate-300">{acceptanceRate === null ? '—' : `${acceptanceRate}%`}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 text-[12px] font-semibold text-slate-900 dark:border-slate-700 dark:text-slate-100">
                <td className="py-2.5 pr-4">All departments</td>
                <td className="px-2 py-2.5 tabular-nums sm:px-4">{summary.total}</td>
                <td className="px-2 py-2.5 tabular-nums sm:px-4">{summary.pending}</td>
                <td className="hidden px-4 py-2.5 tabular-nums sm:table-cell">{summary.accepted}</td>
                <td className="hidden px-4 py-2.5 tabular-nums sm:table-cell">{summary.rejected}</td>
                <td className="hidden py-2.5 pl-4 tabular-nums sm:table-cell">
                  {summary.accepted + summary.rejected > 0
                    ? `${Math.round((summary.accepted / (summary.accepted + summary.rejected)) * 100)}%`
                    : '—'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <Card className="mt-5 p-4">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex flex-1 items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/60 px-3 dark:border-slate-700 dark:bg-slate-800/40">
              <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by applicant, email, program, or previous school"
                aria-label="Search applications"
                className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
              />
            </label>
            <p className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
              Showing <span className="font-medium text-slate-700 dark:text-slate-200">{filtered.length}</span> of {applications.length} applications
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="status-filter" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Decision status</Label>
              <Select
                id="status-filter"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as 'ALL' | ApplicationStatus)}
                className="w-40"
              >
                <option value="ALL">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="ACCEPTED">Accepted</option>
                <option value="REJECTED">Rejected</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="program-filter" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Program</Label>
              <Select id="program-filter" value={programFilter} onChange={(event) => setProgramFilter(event.target.value)} className="w-52">
                <option value="all">All programs</option>
                {programOptions.map((program) => (
                  <option key={program} value={program}>{program}</option>
                ))}
              </Select>
            </div>
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters} className="mb-0.5 text-slate-600 dark:text-slate-300">
                Reset filters
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="mt-4 sm:mt-6 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Application queue</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Most recent submissions first</p>
        </div>
        {summary.pending > 0 && <Badge variant="warning">{summary.pending} awaiting decision</Badge>}
      </div>

      {error && <Alert variant="destructive" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40"><AlertDescription>{error}</AlertDescription></Alert>}

      {applications.length === 0 ? (
        <Card className="mt-4 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No applications have been submitted</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">New applications will appear here for review.</p>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="mt-4 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No applications match this view</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Adjust the search or filters to see more applications.</p>
          {hasFilters && <Button variant="outline" size="sm" className="mt-3" onClick={resetFilters}>Reset filters</Button>}
        </Card>
      ) : (
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          {filtered.map((application) => (
            <Card key={application.id} className="flex min-w-0 flex-col p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {initials(application.applicant_name)}
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate text-[15px] font-semibold text-slate-900 dark:text-slate-100">{application.applicant_name}</h3>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{application.email} · {application.phone}</p>
                  </div>
                </div>
                <Badge variant={STATUS_VARIANTS[application.status]}>{application.status}</Badge>
              </div>

              <dl className="mt-4 grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-slate-50/80 p-3 dark:bg-slate-800/40">
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Program</dt>
                  <dd className="mt-0.5 break-words text-xs font-medium text-slate-900 sm:text-[13px] dark:text-slate-100">{application.program}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Entry term</dt>
                  <dd className="mt-0.5 text-xs font-medium sm:text-[13px] text-slate-900 dark:text-slate-100">{application.entry_term}</dd>
                </div>
                {application.previous_school && (
                  <div className="col-span-2">
                    <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Previous school</dt>
                    <dd className="mt-0.5 break-words text-[13px] text-slate-700 dark:text-slate-300">{application.previous_school}</dd>
                  </div>
                )}
              </dl>

              {application.personal_statement && (
                <div className="mt-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Personal statement</p>
                  <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs leading-5 text-slate-600 dark:text-slate-400">
                    {application.personal_statement}
                  </p>
                </div>
              )}

              <div className="mt-auto flex min-w-0 flex-wrap items-end justify-between gap-3 pt-4">
                <p className="text-[11px] text-slate-400 dark:text-slate-500">Submitted {formatDate(application.submitted_at)}</p>
                {application.status === 'PENDING' ? (
                  <div className="flex gap-2">
                    <Button
                      disabled={savingId === application.id}
                      onClick={() => review(application, 'ACCEPTED')}
                      className="bg-emerald-800 text-white hover:bg-emerald-900"
                    >
                      {savingId === application.id ? <Spinner /> : <Check className="h-4 w-4" />}
                      Accept
                    </Button>
                    <Button disabled={savingId === application.id} onClick={() => review(application, 'REJECTED')} variant="outline">
                      <X className="h-4 w-4" />
                      Reject
                    </Button>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Decision recorded</p>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
