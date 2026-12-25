'use client'

import { FormEvent, useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { PageHeader } from '@/components/ui/page-header'
import { Badge } from '@/components/ui/badge'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'

interface Institution {
  id: string
  code: string
  name: string
  short_name: string | null
  timezone: string
  default_locale: string
  is_active: boolean
}

interface Faculty {
  id: string
  institution_id: string
  code: string
  name: string
  is_active: boolean
}

interface Department {
  id: string
  faculty_id: string
  code: string
  name: string
  description: string | null
  is_active: boolean
}

interface AcademicTerm {
  id: string
  institution_id: string
  code: string
  name: string
  term_type: string
  starts_on: string
  ends_on: string
  registration_opens_at: string | null
  registration_closes_at: string | null
  is_current: boolean
}

interface Course {
  id: string
  institution_id: string
  department_id: string | null
  code: string
  title: string
  credits: number
  is_active: boolean
}

type Tab = 'institutions' | 'faculties' | 'terms' | 'departments' | 'courses'

const staffRoles = ['ADMIN']
const termTypes = ['SEMESTER', 'TRIMESTER', 'QUARTER', 'SUMMER', 'INTERSESSION']
const locales = [
  { value: 'en', label: 'English' },
  { value: 'km', label: 'Khmer' },
]

const emptyInstitution = {
  code: '',
  name: '',
  short_name: '',
  timezone: 'Asia/Phnom_Penh',
  default_locale: 'en',
}
const emptyFaculty = { code: '', name: '' }
const emptyTerm = {
  code: '',
  name: '',
  term_type: 'SEMESTER',
  starts_on: '',
  ends_on: '',
  registration_opens_at: '',
  registration_closes_at: '',
}
const emptyDepartment = { faculty_id: '', code: '', name: '', description: '' }
const emptyCourse = { department_id: '', code: '', title: '', credits: '3' }

const inputClass = 'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-slate-700'
const labelClass = 'text-sm font-medium text-gray-700 dark:text-slate-300'
const headRowClass = 'bg-gray-50 text-gray-600 dark:bg-slate-800 dark:text-slate-300'
const rowClass = 'border-t border-gray-100 dark:border-slate-800'

function toLocalDateTime(value: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export default function RegistrarPage() {
  const [role, setRole] = useState('')
  const [institutions, setInstitutions] = useState<Institution[]>([])
  const [faculties, setFaculties] = useState<Faculty[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [terms, setTerms] = useState<AcademicTerm[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [institutionId, setInstitutionId] = useState('')
  const [tab, setTab] = useState<Tab>('terms')

  const [institutionDraft, setInstitutionDraft] = useState(emptyInstitution)
  const [facultyDraft, setFacultyDraft] = useState(emptyFaculty)
  const [termDraft, setTermDraft] = useState(emptyTerm)
  const [departmentDraft, setDepartmentDraft] = useState(emptyDepartment)
  const [courseDraft, setCourseDraft] = useState(emptyCourse)
  const [editingInstitutionId, setEditingInstitutionId] = useState<string | null>(null)
  const [editingFacultyId, setEditingFacultyId] = useState<string | null>(null)
  const [editingTermId, setEditingTermId] = useState<string | null>(null)
  const [editingDepartmentId, setEditingDepartmentId] = useState<string | null>(null)
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setError(null)
    const supabase = createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      setError(authError?.message ?? 'Sign in to manage registrar records.')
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

    const [institutionResult, facultyResult, departmentResult, termResult, courseResult] = await Promise.all([
      supabase.from('institutions')
        .select('id, code, name, short_name, timezone, default_locale, is_active')
        .order('name'),
      supabase.from('faculties').select('id, institution_id, code, name, is_active').order('code'),
      supabase.from('departments').select('id, faculty_id, code, name, description, is_active').order('code'),
      supabase.from('academic_terms')
        .select('id, institution_id, code, name, term_type, starts_on, ends_on, registration_opens_at, registration_closes_at, is_current')
        .order('starts_on', { ascending: false }),
      supabase.from('courses')
        .select('id, institution_id, department_id, code, title, credits, is_active')
        .order('code'),
    ])

    const queryError = institutionResult.error || facultyResult.error || departmentResult.error
      || termResult.error || courseResult.error
    if (queryError) {
      setError(queryError.message)
      setLoading(false)
      return
    }

    const institutionRows = (institutionResult.data as Institution[]) ?? []
    const facultyRows = (facultyResult.data as Faculty[]) ?? []
    setInstitutions(institutionRows)
    setFaculties(facultyRows)
    setDepartments((departmentResult.data as Department[]) ?? [])
    setTerms((termResult.data as AcademicTerm[]) ?? [])
    setCourses((courseResult.data as Course[]) ?? [])
    setInstitutionId((current) => {
      if (current && institutionRows.some((institution) => institution.id === current)) return current
      return institutionRows[0]?.id ?? ''
    })
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const activeInstitution = institutions.find((institution) => institution.id === institutionId) ?? institutions[0]
  const institutionFaculties = faculties.filter((faculty) => faculty.institution_id === activeInstitution?.id)
  const facultyIds = new Set(institutionFaculties.map((faculty) => faculty.id))
  const institutionDepartments = departments.filter((department) => facultyIds.has(department.faculty_id))
  const institutionTerms = terms.filter((term) => term.institution_id === activeInstitution?.id)
  const institutionCourses = courses.filter((course) => course.institution_id === activeInstitution?.id)
  const isAdmin = role === 'ADMIN'

  // Keep the department draft on a faculty that belongs to the visible institution.
  useEffect(() => {
    setDepartmentDraft((current) => {
      if (current.faculty_id && facultyIds.has(current.faculty_id)) return current
      return { ...current, faculty_id: institutionFaculties[0]?.id ?? '' }
    })
  }, [institutionId, faculties])

  useEffect(() => {
    setCourseDraft((current) => {
      if (!current.department_id) return current
      const visible = departments.some((department) => department.id === current.department_id && facultyIds.has(department.faculty_id))
      return visible ? current : { ...current, department_id: '' }
    })
  }, [institutionId, departments, faculties])

  const selectInstitution = (id: string) => {
    setInstitutionId(id)
    setEditingTermId(null)
    setTermDraft(emptyTerm)
    setEditingDepartmentId(null)
    setDepartmentDraft(emptyDepartment)
    setEditingCourseId(null)
    setCourseDraft(emptyCourse)
    setEditingFacultyId(null)
    setFacultyDraft(emptyFaculty)
    setEditingInstitutionId(null)
    setInstitutionDraft(emptyInstitution)
    setError(null)
    setMessage(null)
  }

  const saveInstitution = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isAdmin) {
      setError('Only administrators can create or change institutions.')
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const payload = {
      code: institutionDraft.code.trim().toUpperCase(),
      name: institutionDraft.name.trim(),
      short_name: institutionDraft.short_name.trim() || null,
      timezone: institutionDraft.timezone.trim() || 'Asia/Phnom_Penh',
      default_locale: institutionDraft.default_locale,
    }
    const result = editingInstitutionId
      ? await supabase.from('institutions').update(payload).eq('id', editingInstitutionId)
      : await supabase.from('institutions').insert(payload)
    if (result.error) {
      setError(result.error.message)
    } else {
      setMessage(editingInstitutionId ? 'Institution updated.' : 'Institution created.')
      setInstitutionDraft(emptyInstitution)
      setEditingInstitutionId(null)
      await loadData()
    }
    setSaving(false)
  }

  const toggleInstitution = async (institution: Institution) => {
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('institutions')
      .update({ is_active: !institution.is_active })
      .eq('id', institution.id)
    if (updateError) setError(updateError.message)
    else {
      setMessage(`${institution.name} ${institution.is_active ? 'deactivated' : 'activated'}.`)
      await loadData()
    }
    setSaving(false)
  }

  const saveFaculty = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isAdmin) { setError('Only administrators can manage faculties.'); return }
    if (!activeInstitution) {
      setError('Create or select an institution first.')
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const payload = {
      institution_id: activeInstitution.id,
      code: facultyDraft.code.trim().toUpperCase(),
      name: facultyDraft.name.trim(),
    }
    const result = editingFacultyId
      ? await supabase.from('faculties').update(payload).eq('id', editingFacultyId)
      : await supabase.from('faculties').insert(payload)
    if (result.error) {
      setError(result.error.message)
    } else {
      setMessage(editingFacultyId ? 'Faculty updated.' : 'Faculty created.')
      setFacultyDraft(emptyFaculty)
      setEditingFacultyId(null)
      await loadData()
    }
    setSaving(false)
  }

  const toggleFaculty = async (faculty: Faculty) => {
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('faculties')
      .update({ is_active: !faculty.is_active })
      .eq('id', faculty.id)
    if (updateError) setError(updateError.message)
    else {
      setMessage(`${faculty.name} ${faculty.is_active ? 'deactivated' : 'activated'}.`)
      await loadData()
    }
    setSaving(false)
  }

  const saveTerm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isAdmin) { setError('Only administrators can manage terms.'); return }
    if (!activeInstitution) {
      setError('No institution is configured yet.')
      return
    }
    if (!termDraft.starts_on || !termDraft.ends_on || termDraft.ends_on <= termDraft.starts_on) {
      setError('A term must end after it starts.')
      return
    }
    if (termDraft.registration_opens_at && termDraft.registration_closes_at
      && termDraft.registration_closes_at <= termDraft.registration_opens_at) {
      setError('Registration must close after it opens.')
      return
    }

    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const payload = {
      institution_id: activeInstitution.id,
      code: termDraft.code.trim().toUpperCase(),
      name: termDraft.name.trim(),
      term_type: termDraft.term_type,
      starts_on: termDraft.starts_on,
      ends_on: termDraft.ends_on,
      registration_opens_at: termDraft.registration_opens_at
        ? new Date(termDraft.registration_opens_at).toISOString()
        : null,
      registration_closes_at: termDraft.registration_closes_at
        ? new Date(termDraft.registration_closes_at).toISOString()
        : null,
    }
    const result = editingTermId
      ? await supabase.from('academic_terms').update(payload).eq('id', editingTermId)
      : await supabase.from('academic_terms').insert(payload)
    if (result.error) {
      setError(result.error.message)
    } else {
      setMessage(editingTermId ? 'Academic term updated.' : 'Academic term created.')
      setTermDraft(emptyTerm)
      setEditingTermId(null)
      await loadData()
    }
    setSaving(false)
  }

  const setCurrentTerm = async (term: AcademicTerm) => {
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    // Only one term per institution may be current, so clear the previous one
    // before promoting this term.
    const { error: clearError } = await supabase
      .from('academic_terms')
      .update({ is_current: false })
      .eq('institution_id', term.institution_id)
      .eq('is_current', true)
    if (clearError) {
      setError(clearError.message)
      setSaving(false)
      return
    }
    const { error: promoteError } = await supabase
      .from('academic_terms')
      .update({ is_current: true })
      .eq('id', term.id)
    if (promoteError) setError(promoteError.message)
    else {
      setMessage(`${term.name} is now the current term.`)
      await loadData()
    }
    setSaving(false)
  }

  const saveDepartment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isAdmin) { setError('Only administrators can manage departments.'); return }
    if (!departmentDraft.faculty_id) {
      setError('Select the faculty that owns this department.')
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const payload = {
      faculty_id: departmentDraft.faculty_id,
      code: departmentDraft.code.trim().toUpperCase(),
      name: departmentDraft.name.trim(),
      description: departmentDraft.description.trim() || null,
    }
    const result = editingDepartmentId
      ? await supabase.from('departments').update(payload).eq('id', editingDepartmentId)
      : await supabase.from('departments').insert(payload)
    if (result.error) {
      setError(result.error.message)
    } else {
      setMessage(editingDepartmentId ? 'Department updated.' : 'Department created.')
      setDepartmentDraft({ ...emptyDepartment, faculty_id: departmentDraft.faculty_id })
      setEditingDepartmentId(null)
      await loadData()
    }
    setSaving(false)
  }

  const saveCourse = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isAdmin) { setError('Only administrators can manage courses.'); return }
    if (!activeInstitution) {
      setError('No institution is configured yet.')
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const payload = {
      institution_id: activeInstitution.id,
      department_id: courseDraft.department_id || null,
      code: courseDraft.code.trim().toUpperCase(),
      title: courseDraft.title.trim(),
      credits: Number(courseDraft.credits),
    }
    const result = editingCourseId
      ? await supabase.from('courses').update(payload).eq('id', editingCourseId)
      : await supabase.from('courses').insert(payload)
    if (result.error) {
      setError(result.error.message)
    } else {
      setMessage(editingCourseId ? 'Course updated.' : 'Course created.')
      setCourseDraft(emptyCourse)
      setEditingCourseId(null)
      await loadData()
    }
    setSaving(false)
  }

  const toggleDepartment = async (department: Department) => {
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('departments')
      .update({ is_active: !department.is_active })
      .eq('id', department.id)
    if (updateError) setError(updateError.message)
    else {
      setMessage(`${department.name} ${department.is_active ? 'deactivated' : 'activated'}.`)
      await loadData()
    }
    setSaving(false)
  }

  const toggleCourse = async (course: Course) => {
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('courses')
      .update({ is_active: !course.is_active })
      .eq('id', course.id)
    if (updateError) setError(updateError.message)
    else {
      setMessage(`${course.code} ${course.is_active ? 'deactivated' : 'activated'}.`)
      await loadData()
    }
    setSaving(false)
  }

  const editInstitution = (institution: Institution) => {
    setEditingInstitutionId(institution.id)
    setInstitutionDraft({
      code: institution.code,
      name: institution.name,
      short_name: institution.short_name ?? '',
      timezone: institution.timezone,
      default_locale: institution.default_locale,
    })
  }

  const editFaculty = (faculty: Faculty) => {
    setEditingFacultyId(faculty.id)
    setFacultyDraft({ code: faculty.code, name: faculty.name })
  }

  const editTerm = (term: AcademicTerm) => {
    setEditingTermId(term.id)
    setTermDraft({
      code: term.code,
      name: term.name,
      term_type: term.term_type,
      starts_on: term.starts_on,
      ends_on: term.ends_on,
      registration_opens_at: toLocalDateTime(term.registration_opens_at),
      registration_closes_at: toLocalDateTime(term.registration_closes_at),
    })
  }

  const editDepartment = (department: Department) => {
    setEditingDepartmentId(department.id)
    setDepartmentDraft({
      faculty_id: department.faculty_id,
      code: department.code,
      name: department.name,
      description: department.description ?? '',
    })
  }

  const editCourse = (course: Course) => {
    setEditingCourseId(course.id)
    setCourseDraft({
      department_id: course.department_id ?? '',
      code: course.code,
      title: course.title,
      credits: String(course.credits),
    })
  }

  const cancelInstitutionEdit = () => {
    setEditingInstitutionId(null)
    setInstitutionDraft(emptyInstitution)
  }

  const cancelFacultyEdit = () => {
    setEditingFacultyId(null)
    setFacultyDraft(emptyFaculty)
  }

  const cancelTermEdit = () => {
    setEditingTermId(null)
    setTermDraft(emptyTerm)
  }

  const cancelDepartmentEdit = () => {
    setEditingDepartmentId(null)
    setDepartmentDraft({ ...emptyDepartment, faculty_id: institutionFaculties[0]?.id ?? '' })
  }

  const cancelCourseEdit = () => {
    setEditingCourseId(null)
    setCourseDraft(emptyCourse)
  }

  if (loading) {
    return (
      <div className="w-full px-4 py-5 text-gray-600 sm:p-8 dark:text-slate-400">
        <Spinner className="mr-2 inline-block align-middle" /> Loading registrar records…
      </div>
    )
  }

  if (!staffRoles.includes(role)) {
    return (
      <div className="w-full px-4 py-5 sm:p-6">
        <Card className="p-8 text-center text-gray-700 dark:text-slate-300">
          The registrar workspace is available to administrators only.
        </Card>
      </div>
    )
  }

  const facultyName = (facultyId: string) => institutionFaculties.find((faculty) => faculty.id === facultyId)?.name ?? '—'
  const departmentName = (departmentId: string | null) =>
    (departmentId ? institutionDepartments.find((department) => department.id === departmentId)?.name : null) ?? '—'
  const currentTerm = institutionTerms.find((term) => term.is_current)

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'institutions', label: 'Institutions', count: institutions.length },
    { id: 'faculties', label: 'Faculties', count: institutionFaculties.length },
    { id: 'terms', label: 'Academic terms', count: institutionTerms.length },
    { id: 'departments', label: 'Departments', count: institutionDepartments.length },
    { id: 'courses', label: 'Courses', count: institutionCourses.length },
  ]

  return (
    <div className="w-full space-y-4 px-4 py-5 sm:space-y-6 sm:p-6">
      <PageHeader
        title="Registrar"
        description={`Institutional reference data for ${activeInstitution?.name ?? 'this institution'}: institutions, faculties, terms, departments and the course catalogue.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {institutions.length > 1 && (
              <Select
                aria-label="Active institution"
                value={activeInstitution?.id ?? ''}
                onChange={(event) => selectInstitution(event.target.value)}
                className="w-56"
              >
                {institutions.map((institution) => (
                  <option key={institution.id} value={institution.id}>{institution.name}</option>
                ))}
              </Select>
            )}
            {currentTerm
              ? <Badge variant="success">Current term: {currentTerm.name}</Badge>
              : <Badge variant="warning">No current term</Badge>}
          </div>
        }
      />

      {error && (
        <Alert variant="destructive" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert variant="success" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}

      <div role="tablist" aria-label="Registrar sections" className="flex flex-wrap gap-2">
        {tabs.map((item) => {
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`registrar-panel-${item.id}`}
              id={`registrar-tab-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {item.label}
              <span className={`ml-2 text-xs ${active ? 'text-emerald-100' : 'text-gray-500 dark:text-slate-500'}`}>{item.count}</span>
            </button>
          )
        })}
      </div>

      {tab === 'institutions' && (
        <section
          role="tabpanel"
          id="registrar-panel-institutions"
          aria-labelledby="registrar-tab-institutions"
          className="space-y-4"
        >
          <Card className="p-4 sm:p-5">
            <h2 className="mb-2 text-lg font-semibold text-gray-900 dark:text-slate-100">
              {editingInstitutionId ? 'Edit institution' : 'New institution'}
            </h2>
            {!isAdmin && (
              <p className="mb-4 text-sm text-gray-600 dark:text-slate-400">
                Only administrators can create or change institutions. You can review the register below.
              </p>
            )}
            {isAdmin && (
              <form onSubmit={saveInstitution} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Label className={labelClass}>
                  Code
                  <Input required maxLength={20} value={institutionDraft.code} onChange={(event) => setInstitutionDraft({ ...institutionDraft, code: event.target.value })} placeholder="e.g. KIT" className={inputClass} />
                </Label>
                <Label className={`${labelClass} lg:col-span-2`}>
                  Name
                  <Input required maxLength={150} value={institutionDraft.name} onChange={(event) => setInstitutionDraft({ ...institutionDraft, name: event.target.value })} placeholder="e.g. KïTH Institute of Technology" className={inputClass} />
                </Label>
                <Label className={labelClass}>
                  Short name
                  <Input maxLength={40} value={institutionDraft.short_name} onChange={(event) => setInstitutionDraft({ ...institutionDraft, short_name: event.target.value })} className={inputClass} />
                </Label>
                <Label className={labelClass}>
                  Timezone
                  <Input required maxLength={64} value={institutionDraft.timezone} onChange={(event) => setInstitutionDraft({ ...institutionDraft, timezone: event.target.value })} placeholder="Asia/Phnom_Penh" className={inputClass} />
                </Label>
                <Label className={labelClass}>
                  Default language
                  <Select value={institutionDraft.default_locale} onChange={(event) => setInstitutionDraft({ ...institutionDraft, default_locale: event.target.value })} className="mt-1">
                    {locales.map((locale) => <option key={locale.value} value={locale.value}>{locale.label}</option>)}
                  </Select>
                </Label>
                <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
                  <Button type="submit" disabled={saving} className="bg-green-700 text-white hover:bg-green-800">
                    {saving ? 'Saving…' : editingInstitutionId ? 'Save changes' : 'Create institution'}
                  </Button>
                  {editingInstitutionId && <Button type="button" variant="outline" onClick={cancelInstitutionEdit}>Cancel</Button>}
                </div>
              </form>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="overflow-x-auto">
              <Table className="w-full text-left text-sm">
                <TableHeader className={headRowClass}>
                  <TableRow>
                    <TableHead scope="col" className="px-3 py-2">Institution</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Timezone</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Language</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Faculties</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Status</TableHead>
                    <TableHead scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {institutions.map((institution) => (
                    <TableRow key={institution.id} className={rowClass}>
                      <TableCell className="px-3 py-3">
                        <p className="font-medium text-gray-900 dark:text-slate-100">{institution.name}</p>
                        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">
                          {institution.code}{institution.short_name ? ` · ${institution.short_name}` : ''}
                        </p>
                      </TableCell>
                      <TableCell className="px-3 py-3">{institution.timezone}</TableCell>
                      <TableCell className="px-3 py-3">{institution.default_locale}</TableCell>
                      <TableCell className="px-3 py-3">{faculties.filter((faculty) => faculty.institution_id === institution.id).length}</TableCell>
                      <TableCell className="px-3 py-3">
                        {institution.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="outline">Inactive</Badge>}
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          {institution.id !== activeInstitution?.id && (
                            <Button type="button" variant="outline" size="sm" onClick={() => selectInstitution(institution.id)} aria-label={`Work on ${institution.name}`}>Open</Button>
                          )}
                          {isAdmin && (
                            <>
                              <Button type="button" variant="outline" size="sm" onClick={() => editInstitution(institution)} aria-label={`Edit ${institution.name}`}>Edit</Button>
                              <Button type="button" size="sm" disabled={saving} onClick={() => void toggleInstitution(institution)} className={institution.is_active ? 'bg-gray-700 text-white hover:bg-gray-800' : 'bg-green-700 text-white hover:bg-green-800'}>
                                {institution.is_active ? 'Deactivate' : 'Activate'}
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {institutions.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="px-3 py-6 text-center text-gray-600 dark:text-slate-400">
                        No institutions have been created.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </section>
      )}

      {tab === 'faculties' && (
        <section
          role="tabpanel"
          id="registrar-panel-faculties"
          aria-labelledby="registrar-tab-faculties"
          className="space-y-4"
        >
          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-lg font-semibold text-gray-900 dark:text-slate-100">
              {editingFacultyId ? 'Edit faculty' : 'New faculty'}
            </h2>
            <form onSubmit={saveFaculty} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Label className={labelClass}>
                Code
                <Input required maxLength={20} value={facultyDraft.code} onChange={(event) => setFacultyDraft({ ...facultyDraft, code: event.target.value })} placeholder="e.g. ENG" className={inputClass} />
              </Label>
              <Label className={`${labelClass} lg:col-span-3`}>
                Name
                <Input required maxLength={150} value={facultyDraft.name} onChange={(event) => setFacultyDraft({ ...facultyDraft, name: event.target.value })} placeholder="e.g. Faculty of Engineering" className={inputClass} />
              </Label>
              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
                <Button type="submit" disabled={saving || !activeInstitution} className="bg-green-700 text-white hover:bg-green-800">
                  {saving ? 'Saving…' : editingFacultyId ? 'Save changes' : 'Create faculty'}
                </Button>
                {editingFacultyId && <Button type="button" variant="outline" onClick={cancelFacultyEdit}>Cancel</Button>}
              </div>
            </form>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="overflow-x-auto">
              <Table className="w-full text-left text-sm">
                <TableHeader className={headRowClass}>
                  <TableRow>
                    <TableHead scope="col" className="px-3 py-2">Faculty</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Departments</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Status</TableHead>
                    <TableHead scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {institutionFaculties.map((faculty) => (
                    <TableRow key={faculty.id} className={rowClass}>
                      <TableCell className="px-3 py-3">
                        <p className="font-medium text-gray-900 dark:text-slate-100">{faculty.name}</p>
                        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">{faculty.code}</p>
                      </TableCell>
                      <TableCell className="px-3 py-3">{departments.filter((department) => department.faculty_id === faculty.id).length}</TableCell>
                      <TableCell className="px-3 py-3">
                        {faculty.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="outline">Inactive</Badge>}
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button type="button" variant="outline" size="sm" onClick={() => editFaculty(faculty)} aria-label={`Edit ${faculty.name}`}>Edit</Button>
                          <Button type="button" size="sm" disabled={saving} onClick={() => void toggleFaculty(faculty)} className={faculty.is_active ? 'bg-gray-700 text-white hover:bg-gray-800' : 'bg-green-700 text-white hover:bg-green-800'}>
                            {faculty.is_active ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {institutionFaculties.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="px-3 py-6 text-center text-gray-600 dark:text-slate-400">
                        {activeInstitution ? 'No faculties have been created for this institution.' : 'Create an institution first.'}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </section>
      )}

      {tab === 'terms' && (
        <section
          role="tabpanel"
          id="registrar-panel-terms"
          aria-labelledby="registrar-tab-terms"
          className="space-y-4"
        >
          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-lg font-semibold text-gray-900 dark:text-slate-100">
              {editingTermId ? 'Edit academic term' : 'New academic term'}
            </h2>
            <form onSubmit={saveTerm} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Label className={labelClass}>
                Code
                <Input required maxLength={20} value={termDraft.code} onChange={(event) => setTermDraft({ ...termDraft, code: event.target.value })} placeholder="e.g. 2026-FALL" className={inputClass} />
              </Label>
              <Label className={`${labelClass} lg:col-span-2`}>
                Name
                <Input required maxLength={120} value={termDraft.name} onChange={(event) => setTermDraft({ ...termDraft, name: event.target.value })} placeholder="e.g. Fall 2026" className={inputClass} />
              </Label>
              <Label className={labelClass}>
                Type
                <Select value={termDraft.term_type} onChange={(event) => setTermDraft({ ...termDraft, term_type: event.target.value })} className="mt-1">
                  {termTypes.map((type) => <option key={type} value={type}>{type.charAt(0) + type.slice(1).toLowerCase()}</option>)}
                </Select>
              </Label>
              <Label className={labelClass}>
                Starts on
                <Input required type="date" value={termDraft.starts_on} onChange={(event) => setTermDraft({ ...termDraft, starts_on: event.target.value })} className={inputClass} />
              </Label>
              <Label className={labelClass}>
                Ends on
                <Input required type="date" value={termDraft.ends_on} onChange={(event) => setTermDraft({ ...termDraft, ends_on: event.target.value })} className={inputClass} />
              </Label>
              <Label className={labelClass}>
                Registration opens
                <Input type="datetime-local" value={termDraft.registration_opens_at} onChange={(event) => setTermDraft({ ...termDraft, registration_opens_at: event.target.value })} className={inputClass} />
              </Label>
              <Label className={labelClass}>
                Registration closes
                <Input type="datetime-local" value={termDraft.registration_closes_at} onChange={(event) => setTermDraft({ ...termDraft, registration_closes_at: event.target.value })} className={inputClass} />
              </Label>
              <div className="flex items-end gap-2">
                <Button type="submit" disabled={saving} className="bg-green-700 text-white hover:bg-green-800">
                  {saving ? 'Saving…' : editingTermId ? 'Save changes' : 'Create term'}
                </Button>
                {editingTermId && <Button type="button" variant="outline" onClick={cancelTermEdit}>Cancel</Button>}
              </div>
            </form>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="overflow-x-auto">
              <Table className="w-full text-left text-sm">
                <TableHeader className={headRowClass}>
                  <TableRow>
                    <TableHead scope="col" className="px-3 py-2">Term</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Type</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Dates</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Registration</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Status</TableHead>
                    <TableHead scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {institutionTerms.map((term) => (
                    <TableRow key={term.id} className={`${rowClass} align-top`}>
                      <TableCell className="px-3 py-3">
                        <p className="font-medium text-gray-900 dark:text-slate-100">{term.name}</p>
                        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">{term.code}</p>
                      </TableCell>
                      <TableCell className="px-3 py-3">{term.term_type}</TableCell>
                      <TableCell className="px-3 py-3">{formatDate(term.starts_on)} – {formatDate(term.ends_on)}</TableCell>
                      <TableCell className="px-3 py-3 text-gray-600 dark:text-slate-400">
                        {term.registration_opens_at && term.registration_closes_at
                          ? `${new Date(term.registration_opens_at).toLocaleDateString()} – ${new Date(term.registration_closes_at).toLocaleDateString()}`
                          : 'Not scheduled'}
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        {term.is_current ? <Badge variant="success">Current</Badge> : <Badge variant="outline">Inactive</Badge>}
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button type="button" variant="outline" size="sm" onClick={() => editTerm(term)} aria-label={`Edit ${term.name}`}>Edit</Button>
                          {!term.is_current && (
                            <Button type="button" size="sm" disabled={saving} onClick={() => void setCurrentTerm(term)} className="bg-green-700 text-white hover:bg-green-800">
                              Set current
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {institutionTerms.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="px-3 py-6 text-center text-gray-600 dark:text-slate-400">
                        No academic terms have been created.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </section>
      )}

      {tab === 'departments' && (
        <section
          role="tabpanel"
          id="registrar-panel-departments"
          aria-labelledby="registrar-tab-departments"
          className="space-y-4"
        >
          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-lg font-semibold text-gray-900 dark:text-slate-100">
              {editingDepartmentId ? 'Edit department' : 'New department'}
            </h2>
            <form onSubmit={saveDepartment} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Label className={`${labelClass} lg:col-span-2`}>
                Faculty
                <Select required value={departmentDraft.faculty_id} onChange={(event) => setDepartmentDraft({ ...departmentDraft, faculty_id: event.target.value })} className="mt-1">
                  <option value="">Select faculty</option>
                  {institutionFaculties.map((faculty) => <option key={faculty.id} value={faculty.id}>{faculty.code} · {faculty.name}</option>)}
                </Select>
              </Label>
              <Label className={labelClass}>
                Code
                <Input required maxLength={20} value={departmentDraft.code} onChange={(event) => setDepartmentDraft({ ...departmentDraft, code: event.target.value })} placeholder="e.g. CS" className={inputClass} />
              </Label>
              <Label className={labelClass}>
                Name
                <Input required maxLength={120} value={departmentDraft.name} onChange={(event) => setDepartmentDraft({ ...departmentDraft, name: event.target.value })} placeholder="e.g. Computer Science" className={inputClass} />
              </Label>
              <Label className={`${labelClass} sm:col-span-2 lg:col-span-4`}>
                Description
                <Input maxLength={250} value={departmentDraft.description} onChange={(event) => setDepartmentDraft({ ...departmentDraft, description: event.target.value })} placeholder="e.g. Handles examination and results." className={inputClass} />
              </Label>
              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
                <Button type="submit" disabled={saving || !institutionFaculties.length} className="bg-green-700 text-white hover:bg-green-800">
                  {saving ? 'Saving…' : editingDepartmentId ? 'Save changes' : 'Create department'}
                </Button>
                {editingDepartmentId && <Button type="button" variant="outline" onClick={cancelDepartmentEdit}>Cancel</Button>}
              </div>
            </form>
            {!institutionFaculties.length && (
              <p className="mt-2 text-sm text-gray-600 dark:text-slate-400">Add a faculty before creating departments.</p>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="overflow-x-auto">
              <Table className="w-full text-left text-sm">
                <TableHeader className={headRowClass}>
                  <TableRow>
                    <TableHead scope="col" className="px-3 py-2">Department</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Faculty</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Courses</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Status</TableHead>
                    <TableHead scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {institutionDepartments.map((department) => (
                    <TableRow key={department.id} className={rowClass}>
                      <TableCell className="px-3 py-3">
                        <p className="font-medium text-gray-900 dark:text-slate-100">{department.name}</p>
                        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-slate-400">{department.code}</p>
                        {department.description && (
                          <p className="mt-1 text-xs text-gray-600 dark:text-slate-400">{department.description}</p>
                        )}
                      </TableCell>
                      <TableCell className="px-3 py-3">{facultyName(department.faculty_id)}</TableCell>
                      <TableCell className="px-3 py-3">{institutionCourses.filter((course) => course.department_id === department.id).length}</TableCell>
                      <TableCell className="px-3 py-3">
                        {department.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="outline">Inactive</Badge>}
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button type="button" variant="outline" size="sm" onClick={() => editDepartment(department)} aria-label={`Edit ${department.name}`}>Edit</Button>
                          <Button type="button" size="sm" disabled={saving} onClick={() => void toggleDepartment(department)} className={department.is_active ? 'bg-gray-700 text-white hover:bg-gray-800' : 'bg-green-700 text-white hover:bg-green-800'}>
                            {department.is_active ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {institutionDepartments.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="px-3 py-6 text-center text-gray-600 dark:text-slate-400">
                        No departments have been created.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </section>
      )}

      {tab === 'courses' && (
        <section
          role="tabpanel"
          id="registrar-panel-courses"
          aria-labelledby="registrar-tab-courses"
          className="space-y-4"
        >
          <Card className="p-4 sm:p-5">
            <h2 className="mb-4 text-lg font-semibold text-gray-900 dark:text-slate-100">
              {editingCourseId ? 'Edit course' : 'New course'}
            </h2>
            <form onSubmit={saveCourse} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <Label className={labelClass}>
                Code
                <Input required maxLength={20} value={courseDraft.code} onChange={(event) => setCourseDraft({ ...courseDraft, code: event.target.value })} placeholder="e.g. CS101" className={inputClass} />
              </Label>
              <Label className={`${labelClass} sm:col-span-1 lg:col-span-2`}>
                Title
                <Input required maxLength={150} value={courseDraft.title} onChange={(event) => setCourseDraft({ ...courseDraft, title: event.target.value })} placeholder="e.g. Introduction to Programming" className={inputClass} />
              </Label>
              <Label className={labelClass}>
                Department
                <Select value={courseDraft.department_id} onChange={(event) => setCourseDraft({ ...courseDraft, department_id: event.target.value })} className="mt-1">
                  <option value="">Unassigned</option>
                  {institutionDepartments.map((department) => <option key={department.id} value={department.id}>{department.code} · {department.name}</option>)}
                </Select>
              </Label>
              <Label className={labelClass}>
                Credits
                <Input required type="number" min="1" max="12" step="1" value={courseDraft.credits} onChange={(event) => setCourseDraft({ ...courseDraft, credits: event.target.value })} className={inputClass} />
              </Label>
              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-5">
                <Button type="submit" disabled={saving} className="bg-green-700 text-white hover:bg-green-800">
                  {saving ? 'Saving…' : editingCourseId ? 'Save changes' : 'Create course'}
                </Button>
                {editingCourseId && <Button type="button" variant="outline" onClick={cancelCourseEdit}>Cancel</Button>}
              </div>
            </form>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="overflow-x-auto">
              <Table className="w-full text-left text-sm">
                <TableHeader className={headRowClass}>
                  <TableRow>
                    <TableHead scope="col" className="px-3 py-2">Code</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Title</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Department</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Credits</TableHead>
                    <TableHead scope="col" className="px-3 py-2">Status</TableHead>
                    <TableHead scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {institutionCourses.map((course) => (
                    <TableRow key={course.id} className={rowClass}>
                      <TableCell className="px-3 py-3 font-medium uppercase tracking-wide text-gray-900 dark:text-slate-100">{course.code}</TableCell>
                      <TableCell className="px-3 py-3">{course.title}</TableCell>
                      <TableCell className="px-3 py-3">{departmentName(course.department_id)}</TableCell>
                      <TableCell className="px-3 py-3">{course.credits}</TableCell>
                      <TableCell className="px-3 py-3">
                        {course.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="outline">Inactive</Badge>}
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button type="button" variant="outline" size="sm" onClick={() => editCourse(course)} aria-label={`Edit ${course.code}`}>Edit</Button>
                          <Button type="button" size="sm" disabled={saving} onClick={() => void toggleCourse(course)} className={course.is_active ? 'bg-gray-700 text-white hover:bg-gray-800' : 'bg-green-700 text-white hover:bg-green-800'}>
                            {course.is_active ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {institutionCourses.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="px-3 py-6 text-center text-gray-600 dark:text-slate-400">
                        No courses have been created.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
        </section>
      )}
    </div>
  )
}
