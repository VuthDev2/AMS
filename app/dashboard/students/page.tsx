'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { CalendarClock, Download, Eye, GraduationCap, Pencil, Save, Search, Upload, UserCheck, Users, X } from 'lucide-react'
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
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { LocalizedText } from '@/components/providers/app-preferences'
import { firstRelation, type Relationship } from '@/lib/neon/relations'
import {
  ACADEMIC_FACULTIES,
  ALL_MAJORS,
  IMPORT_TEMPLATE_HEADER,
  IMPORT_TEMPLATE_SAMPLE,
  STUDENT_BATCHES,
  STUDENT_STATUSES,
  facultyForMajor,
  parseStudentCsv,
  type StudentImportResult,
} from '@/lib/students-import'

interface StudentRecord {
  id: string
  student_id_number: string | null
  program: string | null
  year_level: number | null
  batch: number | null
  entry_year: number | null
  status: string
  user: Relationship<{ full_name: string; email: string; phone: string | null; department: string | null }>
}

interface AcademicTerm {
  name: string
  starts_on: string
  ends_on: string
}

// Roster arrangement follows the last two digits of the student ID
// (e.g. 1702250002 -> 2, so "Chim Lina" comes first).
function arrangementNumber(student: StudentRecord) {
  const match = student.student_id_number?.match(/(\d{1,2})$/)
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

const STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'destructive' | 'secondary' | 'info' | 'outline'> = {
  ACTIVE: 'success',
  ADMITTED: 'info',
  APPLICANT: 'outline',
  ON_LEAVE: 'warning',
  SUSPENDED: 'destructive',
  WITHDRAWN: 'secondary',
  GRADUATED: 'info',
}

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  return `${date.getDate()} ${date.toLocaleDateString('en-US', { month: 'short' })} ${date.getFullYear()}`
}

export default function StudentsPage() {
  const [students, setStudents] = useState<StudentRecord[]>([])
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize] = useState(25)
  const [batchFilter, setBatchFilter] = useState('all')
  const [facultyFilter, setFacultyFilter] = useState('all')
  const [majorFilter, setMajorFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState({ program: '', year_level: '', batch: '', status: '' })
  const [saving, setSaving] = useState(false)
  const [importText, setImportText] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importResult, setImportResult] = useState<StudentImportResult | null>(null)

  const loadStudents = useCallback(async () => {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
      if (profile) setRole(profile.role)
    }
    const [studentsResult, termResult] = await Promise.all([
      supabase
        .from('students')
        .select('id, student_id_number, program, year_level, batch, entry_year, status, user:users(full_name, email, phone, department)')
        .order('created_at', { ascending: false }),
      supabase
        .from('academic_terms')
        .select('name, starts_on, ends_on')
        .eq('is_current', true)
        .maybeSingle(),
    ])

    if (studentsResult.error) setError(studentsResult.error.message)
    else setStudents((studentsResult.data as StudentRecord[]) ?? [])
    if (termResult.data) setTerm(termResult.data as AcademicTerm)
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadStudents()
  }, [loadStudents])

  useEffect(() => {
    setPage(1)
  }, [search, batchFilter, facultyFilter, majorFilter])

  const canManage = ['ADMIN', 'STAFF', 'HOD'].includes(role)

  const facultyOf = useCallback(
    (student: StudentRecord) => facultyForMajor(student.program) || firstRelation(student.user)?.department || '',
    [],
  )

  const availableMajors = facultyFilter === 'all'
    ? ALL_MAJORS
    : ACADEMIC_FACULTIES.find((faculty) => faculty.name === facultyFilter)?.majors ?? ALL_MAJORS

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return students.filter((student) => {
      if (batchFilter !== 'all' && String(student.batch ?? '') !== batchFilter) return false
      if (facultyFilter !== 'all' && facultyOf(student) !== facultyFilter) return false
      if (majorFilter !== 'all' && student.program !== majorFilter) return false
      if (!term) return true
      const user = firstRelation(student.user)
      const fields = [student.student_id_number, student.program, user?.full_name, user?.email]
      return fields.some((field) => field?.toLowerCase().includes(term))
    }).sort((a, b) => {
      const aNumber = arrangementNumber(a)
      const bNumber = arrangementNumber(b)
      if (aNumber !== bNumber) return aNumber - bNumber
      return (firstRelation(a.user)?.full_name ?? '').localeCompare(firstRelation(b.user)?.full_name ?? '')
    })
  }, [batchFilter, facultyFilter, facultyOf, majorFilter, search, students])

  const summary = useMemo(() => ({
    total: students.length,
    active: students.filter((student) => student.status === 'ACTIVE').length,
    onLeave: students.filter((student) => student.status === 'ON_LEAVE').length,
    graduated: students.filter((student) => student.status === 'GRADUATED').length,
  }), [students])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, pageSize, safePage])

  const hasFilters = search.trim() !== '' || batchFilter !== 'all' || facultyFilter !== 'all' || majorFilter !== 'all'

  const resetFilters = () => {
    setSearch('')
    setBatchFilter('all')
    setFacultyFilter('all')
    setMajorFilter('all')
  }

  const startEdit = (student: StudentRecord) => {
    setEditingId(student.id)
    setDraft({
      program: student.program || '',
      year_level: student.year_level ? String(student.year_level) : '',
      batch: student.batch ? String(student.batch) : '',
      status: student.status || 'ACTIVE',
    })
  }

  const cancelEdit = () => {
    setEditingId(null)
  }

  const saveEdit = async (studentId: string) => {
    setSaving(true)
    setError(null)
    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('students')
      .update({
        program: draft.program.trim() || null,
        year_level: draft.year_level ? Number(draft.year_level) : null,
        batch: draft.batch ? Number(draft.batch) : null,
        status: draft.status,
      })
      .eq('id', studentId)
    if (updateError) setError(updateError.message)
    else {
      setStudents((current) => current.map((student) => student.id === studentId ? {
        ...student,
        program: draft.program.trim() || null,
        year_level: draft.year_level ? Number(draft.year_level) : null,
        batch: draft.batch ? Number(draft.batch) : null,
        status: draft.status,
      } : student))
      setEditingId(null)
    }
    setSaving(false)
  }

  const downloadTemplate = () => {
    const blob = new Blob([`${IMPORT_TEMPLATE_HEADER}\n${IMPORT_TEMPLATE_SAMPLE}\n`], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'student-import-template.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return
    setImportError(null)
    setImportResult(null)
    const text = await file.text()
    setImportText(text)
    await runImport(text)
  }

  const runImport = async (text?: string) => {
    const source = text ?? importText
    setImportError(null)
    setImportResult(null)
    const { rows, errors } = parseStudentCsv(source)
    if (rows.length === 0) {
      setImportError(errors.length > 0 ? errors.join(' ') : 'No valid students were found in the CSV.')
      return
    }

    setImporting(true)
    const supabase = createClient()
    const { data, error: importError } = await supabase.rpc('import_students', { p_students: rows })
    if (importError) {
      setImportError(importError.message)
    } else {
      const result = data as StudentImportResult
      setImportResult({ ...result, errors: [...(result.errors ?? []), ...errors.map((message) => ({ row: 0, message }))] })
      await loadStudents()
    }
    setImporting(false)
  }

  const statCards = [
    { label: 'Total records', value: summary.total, helper: term ? `${term.name} registry` : 'All academic records', icon: Users },
    { label: 'Active students', value: summary.active, helper: 'Currently enrolled', icon: UserCheck },
    { label: 'On leave', value: summary.onLeave, helper: 'Approved study breaks', icon: CalendarClock },
    { label: 'Graduated', value: summary.graduated, helper: 'Completed programs', icon: GraduationCap },
  ]

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Student records</LocalizedText>}
        description="Search, review, and maintain academic records across Engineering and Management programs."
        actions={canManage ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={downloadTemplate}>
              <Download className="h-3.5 w-3.5" /> Download template
            </Button>
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-800 px-3 text-sm font-medium text-white transition-colors hover:bg-emerald-900">
              <Upload className="h-4 w-4" /> {importing ? 'Importing…' : 'Import students'}
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                disabled={importing}
                onChange={(event) => void handleImportFile(event.target.files?.[0])}
              />
            </label>
          </div>
        ) : undefined}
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

      {(importError || importResult) && canManage && (
        <div className="mt-5 space-y-3">
          {importError && (
            <Alert variant="destructive">
              <AlertDescription>{importError}</AlertDescription>
            </Alert>
          )}
          {importResult && (
            <Alert className="border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40">
              <AlertDescription>
                <p className="font-medium text-emerald-900 dark:text-emerald-200">
                  Import finished: {importResult.created} created, {importResult.updated} updated, {importResult.failed} failed.
                </p>
                {importResult.errors?.length > 0 && (
                  <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-red-800 dark:text-red-300">
                    {importResult.errors.map((entry, index) => (
                      <li key={`${entry.row}-${index}`}>{entry.row > 0 ? `Row ${entry.row}: ` : ''}{entry.message}</li>
                    ))}
                  </ul>
                )}
              </AlertDescription>
            </Alert>
          )}
        </div>
      )}

      <Card className="mt-5 p-4">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 shadow-sm transition-colors focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/20 sm:max-w-md dark:border-slate-700 dark:bg-slate-900">
              <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name, email, ID, or program"
                aria-label="Search students"
                className="h-9 border-0 bg-transparent px-0 text-sm shadow-none placeholder:text-slate-400 focus-visible:ring-0"
              />
              {search.trim() !== '' && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="shrink-0 rounded p-0.5 text-slate-400 transition-colors hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-36">
              <Label htmlFor="faculty-filter" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Department</Label>
              <Select
                id="faculty-filter"
                value={facultyFilter}
                onChange={(event) => {
                  setFacultyFilter(event.target.value)
                  setMajorFilter('all')
                }}
                className="w-40"
              >
                <option value="all">All departments</option>
                {ACADEMIC_FACULTIES.map((faculty) => (
                  <option key={faculty.name} value={faculty.name}>{faculty.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="major-filter" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Major</Label>
              <Select id="major-filter" value={majorFilter} onChange={(event) => setMajorFilter(event.target.value)} className="w-48">
                <option value="all">All majors</option>
                {availableMajors.map((major) => (
                  <option key={major} value={major}>{major}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="batch-filter" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Batch</Label>
              <Select id="batch-filter" value={batchFilter} onChange={(event) => setBatchFilter(event.target.value)} className="w-36">
                <option value="all">All batches</option>
                {STUDENT_BATCHES.map((batch) => (
                  <option key={batch} value={String(batch)}>Batch {batch}</option>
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
        </div>
      </Card>

      {error && <Alert variant="destructive" className="mt-4"><AlertDescription>{error}</AlertDescription></Alert>}

      <Card className="mt-5 overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Student registry</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {filtered.length} {filtered.length === 1 ? 'record' : 'records'} in the current view
            </p>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">Ordered by student ID arrangement</p>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 p-8 text-sm text-slate-600 dark:text-slate-400"><Spinner /> Loading student records…</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full caption-bottom text-sm">
              <TableHeader>
                <TableRow>
                  <TableHead className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Student</TableHead>
                  <TableHead className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Student ID</TableHead>
                  <TableHead className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Program</TableHead>
                  <TableHead className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Batch / year</TableHead>
                  <TableHead className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Status</TableHead>
                  <TableHead className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.map((student) => {
                  const user = firstRelation(student.user)
                  const isEditing = editingId === student.id
                  const fullName = user?.full_name || 'Profile pending'
                  const faculty = facultyOf(student)
                  return (
                    <TableRow key={student.id} className="border-t border-slate-100 hover:bg-slate-50/60 dark:border-slate-800 dark:hover:bg-slate-800/40">
                      <TableCell className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            {initials(fullName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900 dark:text-slate-100">{fullName}</p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user?.email ?? 'No account linked'}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-4">
                        <span className="whitespace-nowrap font-mono text-xs text-slate-700 dark:text-slate-300">{student.student_id_number || '—'}</span>
                      </TableCell>
                      <TableCell className="px-4 py-4">
                        {isEditing ? (
                          <Select value={draft.program} onChange={(e) => setDraft({ ...draft, program: e.target.value })} className="w-44">
                            <option value="">Not set</option>
                            {ACADEMIC_FACULTIES.map((facultyOption) => (
                              <optgroup key={facultyOption.name} label={facultyOption.name}>
                                {facultyOption.majors.map((major) => <option key={major} value={major}>{major}</option>)}
                              </optgroup>
                            ))}
                          </Select>
                        ) : (
                          <div>
                            <p className="whitespace-nowrap text-[13px] text-slate-800 dark:text-slate-200">{student.program || 'Not declared'}</p>
                            <p className="whitespace-nowrap text-[11px] text-slate-400">{faculty || 'No department'}</p>
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="px-4 py-4">
                        {isEditing ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <Select value={draft.batch} onChange={(e) => setDraft({ ...draft, batch: e.target.value })} className="w-28" aria-label="Batch">
                              <option value="">Unassigned</option>
                              {STUDENT_BATCHES.map((batch) => <option key={batch} value={String(batch)}>Batch {batch}</option>)}
                            </Select>
                            <Input type="number" min={1} max={8} value={draft.year_level} onChange={(e) => setDraft({ ...draft, year_level: e.target.value })} className="w-16" aria-label="Year level" />
                          </div>
                        ) : (
                          <span className="whitespace-nowrap text-[13px] text-slate-700 dark:text-slate-300">
                            {student.batch ? `Batch ${student.batch}` : 'Unassigned'}
                            <span className="text-slate-400"> · </span>
                            {student.year_level ?? student.entry_year ?? '—'}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="px-4 py-4">
                        {isEditing ? (
                          <Select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })} aria-label="Student status">
                            {STUDENT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                          </Select>
                        ) : (
                          <Badge variant={STATUS_VARIANTS[student.status] ?? 'secondary'} className="whitespace-nowrap">{student.status.replace('_', ' ')}</Badge>
                        )}
                      </TableCell>
                      <TableCell className="px-4 py-4">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/dashboard/students/${student.id}`}
                            aria-label={`View ${fullName}'s profile`}
                            title="View profile"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          </Link>
                          {canManage && (
                            isEditing ? (
                              <div className="flex gap-2">
                                <Button size="sm" disabled={saving} onClick={() => void saveEdit(student.id)} className="bg-emerald-800 text-white hover:bg-emerald-900">
                                  <Save className="mr-1 h-3 w-3" /> Save
                                </Button>
                                <Button size="icon" variant="outline" aria-label="Cancel editing" onClick={cancelEdit}>
                                  <X className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            ) : (
                              <Button size="icon" variant="outline" aria-label={`Edit ${fullName}`} title="Edit record" onClick={() => startEdit(student)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell className="px-5 py-12 text-center" colSpan={6}>
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No students match this view</p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Adjust the search or filters to see more records.</p>
                      {hasFilters && (
                        <Button variant="outline" size="sm" className="mt-3" onClick={resetFilters}>Reset filters</Button>
                      )}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </table>
          </div>
        )}
        {!loading && filtered.length > pageSize && (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 sm:flex-row dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Page {safePage} of {totalPages}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</Button>
              <Button variant="outline" size="sm" disabled={safePage >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  )
}
