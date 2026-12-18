'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { BookOpen, CalendarDays, CalendarPlus, GraduationCap, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { PageHeader } from '@/components/ui/page-header'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { ALL_MAJORS } from '@/lib/students-import'

const CURRICULUM_YEARS = [1, 2, 3, 4]

interface RegistrationPeriod {
  id: string
  name: string
  start_at: string
  end_at: string
  is_active: boolean
}

interface DegreeRequirement {
  id: string
  program: string
  course_code: string
  course_name: string | null
  credits: number
  required: boolean
  year_level: number | null
  semester: number | null
}

const emptyPeriod = { name: '', start_at: '', end_at: '' }
const emptyRequirement = {
  program: 'Software Engineering',
  course_code: '',
  course_name: '',
  credits: '3',
  required: true,
  year_level: '1',
  semester: '1',
}
const staffRoles = ['ADMIN']

function scrollToRequirementForm() {
  if (typeof document === 'undefined') return
  document.getElementById('degree-requirement-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function scrollToPeriodForm() {
  if (typeof document === 'undefined') return
  document.getElementById('registration-period-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

function toLocalDateTime(value: string) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export default function AcademicSetupPage() {
  const [role, setRole] = useState('')
  const [periods, setPeriods] = useState<RegistrationPeriod[]>([])
  const [requirements, setRequirements] = useState<DegreeRequirement[]>([])
  const [selectedProgram, setSelectedProgram] = useState('')
  const [periodDraft, setPeriodDraft] = useState(emptyPeriod)
  const [requirementDraft, setRequirementDraft] = useState(emptyRequirement)
  const [editingPeriodId, setEditingPeriodId] = useState<string | null>(null)
  const [editingRequirementId, setEditingRequirementId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  const loadData = useCallback(async () => {
    setError(null)
    const supabase = createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      setError(authError?.message ?? 'Sign in to manage academic setup.')
      setLoading(false)
      return
    }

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
    if (!staffRoles.includes(profile.role)) {
      setLoading(false)
      return
    }

    const [periodResult, requirementResult] = await Promise.all([
      supabase.from('registration_periods')
        .select('id, name, start_at, end_at, is_active')
        .order('start_at', { ascending: false }),
      supabase.from('degree_requirements')
        .select('id, program, course_code, course_name, credits, required, year_level, semester')
        .order('program')
        .order('year_level')
        .order('course_code'),
    ])
    if (periodResult.error || requirementResult.error) {
      setError(periodResult.error?.message ?? requirementResult.error?.message ?? 'Could not load academic setup.')
      setLoading(false)
      return
    }
    setPeriods((periodResult.data as RegistrationPeriod[]) ?? [])
    setRequirements((requirementResult.data as DegreeRequirement[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const savePeriod = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const start = new Date(periodDraft.start_at)
    const end = new Date(periodDraft.end_at)
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
      setError('The registration period end must be later than its start.')
      return
    }

    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const payload = {
      name: periodDraft.name.trim(),
      start_at: start.toISOString(),
      end_at: end.toISOString(),
    }
    const result = editingPeriodId
      ? await supabase.from('registration_periods').update(payload).eq('id', editingPeriodId)
      : await supabase.from('registration_periods').insert(payload)
    if (result.error) {
      setError(result.error.message)
    } else {
      setMessage(editingPeriodId ? 'Registration period updated.' : 'Registration period created.')
      setPeriodDraft(emptyPeriod)
      setEditingPeriodId(null)
      await loadData()
    }
    setSaving(false)
  }

  const activatePeriod = async (period: RegistrationPeriod) => {
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: updateError } = await supabase.rpc('set_registration_period_active', {
      p_period_id: period.id,
      p_is_active: !period.is_active,
    })
    if (updateError) setError(updateError.message)
    else {
      setMessage(period.is_active ? 'Registration period deactivated.' : 'Registration period activated.')
      await loadData()
    }
    setSaving(false)
  }

  const saveRequirement = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const payload = {
      program: requirementDraft.program.trim(),
      course_code: requirementDraft.course_code.trim().toUpperCase(),
      course_name: requirementDraft.course_name.trim() || null,
      credits: Number(requirementDraft.credits),
      required: requirementDraft.required,
      year_level: requirementDraft.year_level ? Number(requirementDraft.year_level) : null,
      semester: requirementDraft.semester ? Number(requirementDraft.semester) : null,
    }
    const result = editingRequirementId
      ? await supabase.from('degree_requirements').update(payload).eq('id', editingRequirementId)
      : await supabase.from('degree_requirements').insert(payload)
    if (result.error) {
      setError(result.error.message)
    } else {
      setMessage(editingRequirementId ? 'Curriculum course updated.' : 'Course added to the curriculum.')
      setRequirementDraft({ ...emptyRequirement, program: activeProgram })
      setEditingRequirementId(null)
      await loadData()
    }
    setSaving(false)
  }

  const deleteRequirement = async (requirement: DegreeRequirement) => {
    if (!window.confirm(`Delete ${requirement.course_code} from the curriculum?`)) return
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: deleteError } = await supabase
      .from('degree_requirements')
      .delete()
      .eq('id', requirement.id)
    if (deleteError) {
      setError(deleteError.message)
    } else {
      setMessage('Course removed from the curriculum.')
      await loadData()
    }
    setSaving(false)
  }

  const editPeriod = (period: RegistrationPeriod) => {
    setEditingPeriodId(period.id)
    setPeriodDraft({
      name: period.name,
      start_at: toLocalDateTime(period.start_at),
      end_at: toLocalDateTime(period.end_at),
    })
  }

  const programs = useMemo(() => {
    const known = new Set<string>(ALL_MAJORS)
    requirements.forEach((requirement) => known.add(requirement.program))
    return [...known].sort((a, b) => a.localeCompare(b))
  }, [requirements])

  const activeProgram = programs.includes(selectedProgram) ? selectedProgram : programs[0] ?? ''

  const activePeriods = periods.filter((period) => period.is_active)
  const programRequirements = requirements.filter((requirement) => requirement.program === activeProgram)
  const programCredits = programRequirements.reduce((total, course) => total + course.credits, 0)
  const unassignedCourses = requirements.filter(
    (requirement) => requirement.program === activeProgram && requirement.year_level === null,
  )

  const addRequirementTo = (year: number) => {
    setEditingRequirementId(null)
    setRequirementDraft({ ...emptyRequirement, program: activeProgram, year_level: String(year) })
    scrollToRequirementForm()
  }

  const editRequirement = (requirement: DegreeRequirement) => {
    scrollToRequirementForm()
    setEditingRequirementId(requirement.id)
    setRequirementDraft({
      program: requirement.program,
      course_code: requirement.course_code,
      course_name: requirement.course_name ?? '',
      credits: String(requirement.credits),
      required: requirement.required,
      year_level: requirement.year_level ? String(requirement.year_level) : '1',
      semester: requirement.semester ? String(requirement.semester) : '1',
    })
  }

  if (loading) {
    return (
      <div className="flex w-full items-center justify-center p-10 text-slate-600">
        <Spinner className="mr-2 inline-block align-middle" /> Loading academic setup…
      </div>
    )
  }

  if (!staffRoles.includes(role)) {
    return (
      <div className="w-full px-4 py-5 sm:p-6">
        <Card className="p-8 text-center text-slate-700">Academic setup is available to administrators only.</Card>
      </div>
    )
  }

  return (
    <div className="w-full space-y-5 px-4 py-5 sm:px-6 sm:py-7 lg:px-8">
      <PageHeader
        className="mb-0"
        title={<LocalizedText>Academic Setup</LocalizedText>}
        description="Manage registration windows and the year-by-year curriculum for each program."
        actions={
          <>
            <Button type="button" variant="outline" onClick={scrollToPeriodForm}>
              <CalendarPlus aria-hidden="true" />
              New registration period
            </Button>
            <Button type="button" onClick={() => addRequirementTo(1)}>
              <Plus aria-hidden="true" />
              Add course
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="destructive" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}

      <section aria-label="Academic setup overview" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-3 p-4 shadow-none">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            <CalendarDays aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active registration periods</p>
            <p className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">{activePeriods.length}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {periods.length === 0 ? 'No periods created yet' : `${periods.length} period${periods.length === 1 ? '' : 's'} configured`}
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4 shadow-none">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300">
            <GraduationCap aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Programs</p>
            <p className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">{programs.length}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">Available to manage</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4 shadow-none">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300">
            <BookOpen aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Courses in {activeProgram || 'selected program'}</p>
            <p className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">{programRequirements.length}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">Across all study years</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-4 shadow-none">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            <GraduationCap aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Curriculum credits</p>
            <p className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">{programCredits}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">For {activeProgram || 'selected program'}</p>
          </div>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <CardTitle>Registration periods</CardTitle>
              <CardDescription>Create and activate the windows when students can register.</CardDescription>
            </div>
            {activePeriods.length > 0 && (
              <Badge variant="success" className="w-fit">
                {activePeriods.length} active
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <form id="registration-period-form" onSubmit={savePeriod} className="grid scroll-mt-24 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-950/40">
            <Label className="text-sm font-medium text-slate-700">
              Period name
              <Input
                required
                maxLength={100}
                value={periodDraft.name}
                onChange={(event) => setPeriodDraft({ ...periodDraft, name: event.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                placeholder="e.g. Fall 2026 registration"
              />
            </Label>
            <Label className="text-sm font-medium text-slate-700">
              Starts
              <Input
                required
                type="datetime-local"
                value={periodDraft.start_at}
                onChange={(event) => setPeriodDraft({ ...periodDraft, start_at: event.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </Label>
            <Label className="text-sm font-medium text-slate-700">
              Ends
              <Input
                required
                type="datetime-local"
                value={periodDraft.end_at}
                onChange={(event) => setPeriodDraft({ ...periodDraft, end_at: event.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </Label>
            <div className="flex items-end gap-2">
              <Button type="submit" disabled={saving} className="bg-emerald-800 text-white hover:bg-emerald-900">
                {saving ? 'Saving…' : editingPeriodId ? 'Save changes' : 'Create period'}
              </Button>
              {editingPeriodId && (
                <Button type="button" variant="outline" onClick={() => { setEditingPeriodId(null); setPeriodDraft(emptyPeriod) }}>
                  Cancel
                </Button>
              )}
            </div>
          </form>

          <div className="space-y-3">
            {periods.map((period) => (
              <div
                key={period.id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 transition-colors hover:bg-slate-50/60 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-slate-900">{period.name}</p>
                    <Badge variant={period.is_active ? 'success' : 'outline'}>
                      {period.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {new Date(period.start_at).toLocaleString()} – {new Date(period.end_at).toLocaleString()}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => editPeriod(period)}>
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving}
                    onClick={() => void activatePeriod(period)}
                    className={period.is_active ? 'bg-slate-700 text-white hover:bg-slate-800' : 'bg-emerald-800 text-white hover:bg-emerald-900'}
                  >
                    {period.is_active ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              </div>
            ))}
            {periods.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                No registration periods have been created yet.
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle>Curriculum</CardTitle>
              <CardDescription>
                Course requirements for each program, organised by study year.
                {activeProgram ? ` ${programRequirements.length} courses · ${programCredits} total credits.` : ''}
              </CardDescription>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <Label className="text-sm font-medium text-slate-700">
                Search courses
                <Input
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search by code or name"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 sm:w-64"
                />
              </Label>
              <Label className="text-sm font-medium text-slate-700">
                Program
                <Select
                  value={activeProgram}
                  onChange={(event) => setSelectedProgram(event.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 sm:w-64"
                >
                {programs.map((program) => (
                  <option key={program} value={program}>
                    {program}
                  </option>
                ))}
              </Select>
                         </Label>
          </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {(() => {
              const query = searchQuery.trim().toLowerCase()
              // Group courses by (year, semester).
              const sections = new Map<string, DegreeRequirement[]>()
              for (const requirement of requirements) {
                if (requirement.program !== activeProgram) continue
                if (query && !requirement.course_code.toLowerCase().includes(query) && !(requirement.course_name ?? '').toLowerCase().includes(query)) continue
                const key = `${requirement.year_level ?? 0}|${requirement.semester ?? 0}`
                if (!sections.has(key)) sections.set(key, [])
                sections.get(key)!.push(requirement)
              }
              const sortedKeys = [...sections.keys()].sort((a, b) => {
                const [ay, as] = a.split('|').map(Number)
                const [by, bs] = b.split('|').map(Number)
                if (ay !== by) return ay - by
                return as - bs
              })
              if (sortedKeys.length === 0) {
                return (
                  <div className="col-span-full rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                    {query ? 'No matching courses.' : 'No courses yet.'}
                  </div>
                )
              }
              return sortedKeys.map((key) => {
                const [yearNum, semNum] = key.split('|').map(Number)
                const courses = sections.get(key)!
                const credits = courses.reduce((total, course) => total + course.credits, 0)
                const title =
                  semNum === 0
                    ? `Year ${yearNum || '—'}`
                    : `Year ${yearNum || '—'}: Semester ${semNum === 1 ? 'I' : 'II'}`
                return (
                  <Card key={key} className="overflow-hidden border-slate-200/80 shadow-none">
                    <div className="flex items-center justify-between gap-2 bg-emerald-700 px-4 py-2.5 text-white">
                      <span className="text-sm font-semibold">{title}</span>
                      <Badge className="bg-white/20 text-white hover:bg-white/20">{credits} credits</Badge>
                    </div>
                    <Table className="w-full text-sm">
                      <TableHeader>
                        <TableRow className="bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                          <TableHead className="px-4 py-2 font-semibold">Subjects</TableHead>
                          <TableHead className="px-4 py-2 text-right font-semibold">Credits</TableHead>
                          <TableHead className="px-4 py-2 text-right font-semibold">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {courses.map((course) => (
                          <TableRow key={course.id} className="border-t border-slate-100">
                            <TableCell className="px-4 py-2 align-top">
                              <p className="font-medium text-slate-900 dark:text-slate-100">{course.course_name || course.course_code}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">{course.course_code}</p>
                            </TableCell>
                            <TableCell className="px-4 py-2 text-right font-medium text-slate-700 dark:text-slate-300">{course.credits}</TableCell>
                            <TableCell className="px-4 py-2 text-right">
                              <div className="flex justify-end gap-1">
                                <Button type="button" variant="ghost" size="sm" onClick={() => editRequirement(course)}>
                                  Edit
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="text-red-600 hover:text-red-700"
                                  disabled={saving}
                                  onClick={() => void deleteRequirement(course)}
                                >
                                  Delete
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                        <TableRow className="border-t-2 border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/20">
                          <TableCell className="px-4 py-2 font-semibold text-emerald-900 dark:text-emerald-200">Total</TableCell>
                          <TableCell className="px-4 py-2 text-right font-bold text-emerald-900 dark:text-emerald-200">{credits}</TableCell>
                          <TableCell className="px-4 py-2" />
                        </TableRow>
                      </TableBody>
                    </Table>
                    <div className="border-t border-slate-100 px-4 py-2 dark:border-slate-800">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() => addRequirementTo(yearNum || 1)}
                      >
                        Add course
                      </Button>
                    </div>
                  </Card>
                )
              })
            })()}
          </div>

          {unassignedCourses.length > 0 && (
            <Card className="border-slate-200/80 shadow-none">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Year not set</CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <ul className="space-y-2">
                  {unassignedCourses.map((course) => (
                    <li key={course.id} className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{course.course_code}</p>
                          <Badge variant={course.required ? 'info' : 'outline'} className="px-2 py-0 text-[10px]">
                            {course.required ? 'Required' : 'Elective'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                          {course.course_name || 'No title'} · {course.credits} credits
                        </p>
                      </div>
                      <Button type="button" variant="ghost" size="sm" onClick={() => editRequirement(course)} aria-label={`Edit ${course.course_code}`}>
                        Edit
                      </Button>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <Card id="degree-requirement-form" className="scroll-mt-24 border-slate-200/80 shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{editingRequirementId ? 'Edit curriculum course' : 'Add a course'}</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <form onSubmit={saveRequirement} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Label className="text-sm font-medium text-slate-700">
                  Program
                  <Select
                    required
                    value={requirementDraft.program}
                    onChange={(event) => setRequirementDraft({ ...requirementDraft, program: event.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    {programs.map((program) => (
                      <option key={program} value={program}>
                        {program}
                      </option>
                    ))}
                  </Select>
                </Label>
                <Label className="text-sm font-medium text-slate-700">
                  Course code
                  <Input
                    required
                    maxLength={30}
                    value={requirementDraft.course_code}
                    onChange={(event) => setRequirementDraft({ ...requirementDraft, course_code: event.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                    placeholder="e.g. CS101"
                  />
                </Label>
                <Label className="text-sm font-medium text-slate-700 lg:col-span-2">
                  Course name
                  <Input
                    maxLength={120}
                    value={requirementDraft.course_name}
                    onChange={(event) => setRequirementDraft({ ...requirementDraft, course_name: event.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                    placeholder="Course title"
                  />
                </Label>
                <Label className="text-sm font-medium text-slate-700">
                  Study year
                  <Select
                    required
                    value={requirementDraft.year_level}
                    onChange={(event) => setRequirementDraft({ ...requirementDraft, year_level: event.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    {CURRICULUM_YEARS.map((year) => (
                      <option key={year} value={String(year)}>
                        Year {year}
                      </option>
                    ))}
                  </Select>
                </Label>
                <Label className="text-sm font-medium text-slate-700">
                  Semester
                  <Select
                    value={requirementDraft.semester}
                    onChange={(event) => setRequirementDraft({ ...requirementDraft, semester: event.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="">Not set</option>
                    <option value="1">Semester I</option>
                    <option value="2">Semester II</option>
                  </Select>
                </Label>
                <Label className="text-sm font-medium text-slate-700">
                  Credits
                  <Input
                    required
                    type="number"
                    min="1"
                    step="1"
                    value={requirementDraft.credits}
                    onChange={(event) => setRequirementDraft({ ...requirementDraft, credits: event.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </Label>
                <Label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                  <Input
                    type="checkbox"
                    checked={requirementDraft.required}
                    onChange={(event) => setRequirementDraft({ ...requirementDraft, required: event.target.checked })}
                  />
                  Required course
                </Label>
                <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
                  <Button type="submit" disabled={saving} className="bg-emerald-800 text-white hover:bg-emerald-900">
                    {saving ? 'Saving…' : editingRequirementId ? 'Save changes' : 'Add requirement'}
                  </Button>
                  {editingRequirementId && (
                    <Button type="button" variant="outline" onClick={() => { setEditingRequirementId(null); setRequirementDraft(emptyRequirement) }}>
                      Cancel
                    </Button>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>
        </CardContent>
      </Card>
    </div>
  )
}
