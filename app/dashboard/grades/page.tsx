'use client'

import { useEffect, useMemo, useState } from 'react'
import { Award, BookOpen, Building2, CalendarDays, ClipboardCheck, GraduationCap, TrendingUp, Users } from 'lucide-react'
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
import { firstRelation, type Relationship } from '@/lib/neon/relations'
import { gradePointFromPercentage } from '@/lib/grades'

interface ClassOption {
  id: string
  course_code: string
  course_name: string
  semester: string
  credits: number
}

interface EnrolledStudent {
  id: string
  student_id_number: string | null
  user: Relationship<{ full_name: string }>
}

interface GradeRow {
  id: string
  student_id: string
  score: number
  max_score: number
  letter_grade: string | null
  updated_at: string
  course: Relationship<ClassOption>
}

interface InternshipGrade {
  id: string
  internship_title: string
  organization: string
  term: string | null
  score: number
  letter_grade: string | null
  feedback: string | null
  evaluated_on: string
}

interface GradeDraft {
  score: string
  max_score: string
  letter_grade: string
  comments: string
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

function semesterYear(semester: string) {
  const match = semester.match(/(\d{4})/)
  return match ? Number(match[1]) : 0
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('')
}

function percentageColor(percentage: number) {
  if (percentage >= 80) return 'text-emerald-800 dark:text-emerald-300'
  if (percentage >= 60) return 'text-amber-600 dark:text-amber-400'
  return 'text-red-600 dark:text-red-400'
}

function percentageBar(percentage: number) {
  if (percentage >= 80) return 'bg-emerald-700'
  if (percentage >= 60) return 'bg-amber-500'
  return 'bg-red-500'
}

export default function GradesPage() {
  const [role, setRole] = useState('')
  const [userId, setUserId] = useState('')
  const [studentId, setStudentId] = useState('')
  const [classes, setClasses] = useState<ClassOption[]>([])
  const [selectedClassId, setSelectedClassId] = useState('')
  const [students, setStudents] = useState<EnrolledStudent[]>([])
  const [grades, setGrades] = useState<GradeRow[]>([])
  const [internshipGrades, setInternshipGrades] = useState<InternshipGrade[]>([])
  const [drafts, setDrafts] = useState<Record<string, GradeDraft>>({})
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [loading, setLoading] = useState(true)
  const [savingStudent, setSavingStudent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [internshipError, setInternshipError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const gpaSummary = useMemo(() => {
    let totalCredits = 0
    let totalPoints = 0
    const bySemester = new Map<string, { credits: number; points: number }>()
    for (const grade of grades) {
      const course = firstRelation(grade.course)
      const credits = Number(course?.credits ?? 3)
      const percentage = Number(grade.max_score) > 0 ? (Number(grade.score) / Number(grade.max_score)) * 100 : 0
      const gp = gradePointFromPercentage(percentage)
      totalCredits += credits
      totalPoints += gp * credits
      const semester = course?.semester || 'Unknown'
      const entry = bySemester.get(semester) ?? { credits: 0, points: 0 }
      entry.credits += credits
      entry.points += gp * credits
      bySemester.set(semester, entry)
    }
    const cgpa = totalCredits ? totalPoints / totalCredits : 0
    const semesterGpas = Array.from(bySemester.entries()).map(([semester, value]) => ({
      semester,
      gpa: value.credits ? value.points / value.credits : 0,
      credits: value.credits,
    }))
    return { cgpa, totalCredits, semesterGpas }
  }, [grades])

  useEffect(() => {
    const loadPage = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setError('Sign in to view grades.')
        setLoading(false)
        return
      }
      setUserId(user.id)

      const { data: profile, error: profileError } = await supabase.from('users').select('role').eq('id', user.id).single()
      if (profileError || !profile) {
        setError(profileError?.message || 'Profile not found.')
        setLoading(false)
        return
      }
      setRole(profile.role)

      const { data: termData } = await supabase
        .from('academic_terms')
        .select('name, starts_on, ends_on')
        .eq('is_current', true)
        .maybeSingle()
      if (termData) setTerm(termData as AcademicTerm)

      if (profile.role === 'STUDENT') {
        const { data: student, error: studentError } = await supabase.from('students').select('id').eq('user_id', user.id).single()
        if (studentError || !student) setError(studentError?.message || 'Student profile not found.')
        else setStudentId(student.id)
      } else if (profile.role === 'LECTURER') {
        const { data: lecturer, error: lecturerError } = await supabase.from('lecturers').select('id').eq('user_id', user.id).single()
        if (lecturerError || !lecturer) {
          setError(lecturerError?.message || 'Lecturer profile not found.')
          setLoading(false)
          return
        }
        const { data: classData, error: classError } = await supabase
          .from('classes')
          .select('id, course_code, course_name, semester, credits')
          .eq('lecturer_id', lecturer.id)
          .order('semester', { ascending: false })
        if (classError) setError(classError.message)
        else {
          const rows = (classData as ClassOption[]) ?? []
          setClasses(rows)
          setSelectedClassId(rows[0]?.id ?? '')
        }
      } else {
        setError('Grade entry is available to lecturers. Students can view their own grades.')
      }
      setLoading(false)
    }
    void loadPage()
  }, [])

  useEffect(() => {
    if (role !== 'STUDENT' || !studentId) return
    const loadGrades = async () => {
      const supabase = createClient()
      const [courseResult, internshipResult] = await Promise.all([
        supabase
          .from('course_grades')
          .select('id, student_id, score, max_score, letter_grade, updated_at, course:classes(id, course_code, course_name, semester, credits)')
          .eq('student_id', studentId)
          .order('updated_at', { ascending: false }),
        supabase
          .from('internship_results')
          .select('id, internship_title, organization, term, score, letter_grade, feedback, evaluated_on')
          .eq('student_id', studentId)
          .eq('status', 'PUBLISHED')
          .order('evaluated_on', { ascending: false }),
      ])
      if (courseResult.error) setError(courseResult.error.message)
      else setGrades((courseResult.data as GradeRow[]) ?? [])
      if (internshipResult.error) {
        const missingTable = internshipResult.error.code === 'PGRST205'
          || internshipResult.error.code === '42P01'
          || (/internship_results/i.test(internshipResult.error.message)
            && /schema cache|does not exist/i.test(internshipResult.error.message))
        setInternshipError(missingTable
          ? 'Internship results are not available yet. Apply database migration 0024_internship_results.sql to enable them.'
          : internshipResult.error.message)
      } else {
        setInternshipGrades((internshipResult.data as InternshipGrade[]) ?? [])
      }
    }
    void loadGrades()
  }, [role, studentId])

  useEffect(() => {
    if (role !== 'LECTURER' || !selectedClassId) return
    const loadRoster = async () => {
      setError(null)
      const supabase = createClient()
      const { data: enrollmentData, error: enrollmentError } = await supabase
        .from('class_enrollments')
        .select('student:students(id, student_id_number, user:users(full_name))')
        .eq('class_id', selectedClassId)
        .eq('status', 'ENROLLED')
      if (enrollmentError) {
        setError(enrollmentError.message)
        return
      }
      const roster = ((enrollmentData ?? []) as Array<{ student: Relationship<EnrolledStudent> }>)
        .flatMap((row) => {
          const student = firstRelation(row.student)
          return student ? [student] : []
        })
      setStudents(roster)

      const { data: gradeData, error: gradeError } = await supabase
        .from('course_grades')
        .select('id, student_id, score, max_score, letter_grade, updated_at')
        .eq('class_id', selectedClassId)
      if (gradeError) {
        setError(gradeError.message)
        return
      }
      const currentGrades = (gradeData as GradeRow[]) ?? []
      setGrades(currentGrades)
      setDrafts(Object.fromEntries(roster.map((student) => {
        const grade = currentGrades.find((item) => item.student_id === student.id)
        return [student.id, {
          score: grade ? String(grade.score) : '',
          max_score: grade ? String(grade.max_score) : '100',
          letter_grade: grade?.letter_grade ?? '',
          comments: '',
        }]
      })))
    }
    void loadRoster()
  }, [role, selectedClassId])

  const saveGrade = async (targetStudentId: string) => {
    const draft = drafts[targetStudentId]
    const score = Number(draft?.score)
    const maxScore = Number(draft?.max_score)
    if (!draft || !Number.isFinite(score) || !Number.isFinite(maxScore) || score < 0 || maxScore <= 0 || score > maxScore) {
      setError('Enter a valid score between zero and the maximum score.')
      return
    }

    setSavingStudent(targetStudentId)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: saveError } = await supabase.from('course_grades').upsert({
      class_id: selectedClassId,
      student_id: targetStudentId,
      score,
      max_score: maxScore,
      letter_grade: draft.letter_grade.trim() || null,
      comments: draft.comments.trim() || null,
      entered_by: userId,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'class_id,student_id' })
    if (saveError) setError(saveError.message)
    else setMessage('Grade saved.')
    setSavingStudent(null)
  }

  const latestSemester = useMemo(
    () => [...gpaSummary.semesterGpas].sort((a, b) => semesterYear(b.semester) - semesterYear(a.semester))[0],
    [gpaSummary.semesterGpas],
  )

  const courseAverage = useMemo(() => {
    if (grades.length === 0) return null
    const percentages = grades
      .filter((grade) => Number(grade.max_score) > 0)
      .map((grade) => (Number(grade.score) / Number(grade.max_score)) * 100)
    if (percentages.length === 0) return null
    return percentages.reduce((sum, value) => sum + value, 0) / percentages.length
  }, [grades])

  if (loading) {
    return <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8"><div className="flex items-center gap-2 py-10 text-sm text-slate-600 dark:text-slate-400"><Spinner /> Loading grades…</div></div>
  }

  if (role === 'STUDENT') {
    const statCards = [
      { label: 'CGPA', value: gpaSummary.cgpa.toFixed(2), helper: `Across ${gpaSummary.totalCredits} credits`, icon: GraduationCap },
      { label: 'Credits attempted', value: String(gpaSummary.totalCredits), helper: 'Graded coursework', icon: Award },
      { label: 'Courses graded', value: String(grades.length), helper: 'Published results', icon: BookOpen },
      { label: latestSemester ? `GPA · ${latestSemester.semester}` : 'Semester GPA', value: latestSemester ? latestSemester.gpa.toFixed(2) : '—', helper: latestSemester ? `${latestSemester.credits} credits` : 'No semester data', icon: TrendingUp },
    ]
    return (
      <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <AcademicHeader
          title={<LocalizedText>My grades</LocalizedText>}
          description="View your academic course results and internship evaluation in one place."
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
                <p className="mt-3 truncate text-2xl font-semibold leading-none sm:text-[1.75rem] tracking-tight text-slate-900 dark:text-slate-100">{stat.value}</p>
                <p className="mt-1.5 text-[11px] leading-4 sm:mt-2 sm:text-xs sm:leading-5 text-slate-500 dark:text-slate-400">{stat.helper}</p>
              </Card>
            )
          })}
        </div>

        {error && <Alert variant="destructive" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40"><AlertDescription>{error}</AlertDescription></Alert>}

        <div className="mt-4 sm:mt-6 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Academic course results</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{grades.length} {grades.length === 1 ? 'course result' : 'course results'}</p>
          </div>
        </div>

        {grades.length === 0 ? (
          <Card className="mt-4 p-10 text-center">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No grades have been published yet</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Results will appear here once your lecturers submit them.</p>
          </Card>
        ) : (
          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            {grades.map((grade) => {
              const course = firstRelation(grade.course)
              const percentage = Number(grade.max_score) > 0 ? (Number(grade.score) / Number(grade.max_score)) * 100 : 0
              return (
                <Card key={grade.id} className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {course?.course_code ?? 'Course'}
                        </span>
                        <h3 className="truncate text-[15px] font-semibold text-slate-900 dark:text-slate-100">{course?.course_name ?? 'Untitled course'}</h3>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{course?.semester ?? 'Unknown term'}</p>
                    </div>
                    {grade.letter_grade && <Badge variant="info" className="whitespace-nowrap">{grade.letter_grade}</Badge>}
                  </div>

                  <div className="mt-5 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Final score</p>
                      <p className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                        {Number(grade.score)} <span className="text-sm font-normal text-slate-400">/ {Number(grade.max_score)}</span>
                      </p>
                    </div>
                    <p className={`text-xl font-semibold ${percentageColor(percentage)}`}>{percentage.toFixed(1)}%</p>
                  </div>

                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className={`h-full rounded-full ${percentageBar(percentage)}`} style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }} />
                  </div>

                  <p className="mt-3 text-[11px] text-slate-400 dark:text-slate-500">
                    Updated {new Date(grade.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </Card>
              )
            })}
          </div>
        )}

        <section aria-labelledby="internship-results-heading" className="mt-8 border-t border-slate-200/80 pt-6 dark:border-slate-800">
          <div className="mb-4">
            <h2 id="internship-results-heading" className="text-base font-semibold text-slate-900 dark:text-slate-100">Internship results</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Internship evaluations are shown separately from academic course grades.
            </p>
          </div>

          {internshipError ? (
            <Alert variant="destructive" className="rounded-lg">
              <AlertDescription>{internshipError}</AlertDescription>
            </Alert>
          ) : internshipGrades.length === 0 ? (
            <Card className="p-7 text-center">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No internship results have been published yet</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Published internship scores and feedback will appear here.
              </p>
            </Card>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {internshipGrades.map((result) => {
                const percentage = Number(result.score)
                return (
                  <Card key={result.id} className="overflow-hidden">
                    <div className="h-1 bg-gradient-to-r from-emerald-700 via-teal-500 to-sky-500" />
                    <div className="p-5">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="success">Published</Badge>
                            {result.term && <span className="text-xs text-slate-500 dark:text-slate-400">{result.term}</span>}
                          </div>
                          <h3 className="mt-2 text-base font-semibold text-slate-900 dark:text-slate-100">{result.internship_title}</h3>
                          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400">
                            <Building2 aria-hidden="true" className="h-4 w-4 shrink-0" />
                            {result.organization}
                          </p>
                        </div>
                        <div className="shrink-0 rounded-xl bg-slate-50 px-4 py-3 sm:min-w-28 sm:text-right dark:bg-slate-800/70">
                          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Final score</p>
                          <p className={`mt-0.5 text-2xl font-bold tabular-nums ${percentageColor(percentage)}`}>
                            {percentage.toFixed(1)}<span className="text-sm font-medium">%</span>
                          </p>
                          {result.letter_grade && <p className="mt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">Grade {result.letter_grade}</p>}
                        </div>
                      </div>
                      <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${percentageBar(percentage)}`}
                          style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}
                        />
                      </div>
                      {result.feedback && (
                        <div className="mt-4 rounded-xl border border-slate-200/80 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Evaluator feedback</p>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-300">{result.feedback}</p>
                        </div>
                      )}
                      <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500">
                        <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
                        Evaluated {new Date(`${result.evaluated_on}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </section>
      </div>
    )
  }

  if (role !== 'LECTURER') {
    return (
      <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <AcademicHeader
          title={<LocalizedText>Grade entry</LocalizedText>}
          description="Grade management for assigned course sections."
        />
        <Card className="p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Grade entry is restricted to lecturers</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{error || 'Students can view their own published grades.'}</p>
        </Card>
      </div>
    )
  }

  const selectedCourse = classes.find((course) => course.id === selectedClassId)
  const lecturerStats = [
    { label: 'Assigned courses', value: String(classes.length), helper: 'Teaching this term', icon: BookOpen },
    { label: 'Enrolled students', value: String(students.length), helper: selectedCourse ? `${selectedCourse.course_code} roster` : 'Selected course', icon: Users },
    { label: 'Grades entered', value: String(grades.length), helper: selectedCourse ? `${selectedCourse.course_code} results` : 'Selected course', icon: ClipboardCheck },
    { label: 'Course average', value: courseAverage === null ? '—' : `${courseAverage.toFixed(1)}%`, helper: 'Across recorded grades', icon: TrendingUp },
  ]

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Grade entry</LocalizedText>}
        description="Enter or update grades for students in your assigned course sections."
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {lecturerStats.map((stat) => {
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

      {classes.length > 0 && (
        <Card className="mt-5 p-4">
          <Label htmlFor="grade-course" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Course section</Label>
          <Select id="grade-course" value={selectedClassId} onChange={(event) => setSelectedClassId(event.target.value)} className="max-w-lg">
            {classes.map((course) => <option key={course.id} value={course.id}>{course.course_code} · {course.course_name} ({course.semester})</option>)}
          </Select>
        </Card>
      )}

      {error && <Alert variant="destructive" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40"><AlertDescription>{error}</AlertDescription></Alert>}
      {message && <Alert variant="success" className="mt-5 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/40"><AlertDescription>{message}</AlertDescription></Alert>}

      {classes.length === 0 ? (
        <Card className="mt-5 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No courses are assigned to your lecturer profile</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Assigned sections will appear here once published.</p>
        </Card>
      ) : students.length === 0 ? (
        <Card className="mt-5 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No students are enrolled in this course</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Enrollments must be recorded before grades can be entered.</p>
        </Card>
      ) : (
        <Card className="mt-5 overflow-hidden">
          <div className="flex flex-col gap-1 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Grade roster</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {selectedCourse ? `${selectedCourse.course_code} · ${selectedCourse.course_name}` : 'Selected course'} · {students.length} students
              </p>
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">Scores are saved per student</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full caption-bottom text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                  <th className="px-5 py-3 text-left font-semibold">Student</th>
                  <th className="px-5 py-3 text-left font-semibold">Score</th>
                  <th className="px-5 py-3 text-left font-semibold">Out of</th>
                  <th className="px-5 py-3 text-left font-semibold">Letter grade</th>
                  <th className="px-5 py-3 text-left font-semibold"><span className="sr-only">Save</span></th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => {
                  const studentName = firstRelation(student.user)?.full_name || 'Student'
                  return (
                    <tr key={student.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            {initials(studentName)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900 dark:text-slate-100">{studentName}</p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{student.student_id_number || 'No student ID'}</p>
                          </div>
                        </div>
                      </td>
                      {(['score', 'max_score', 'letter_grade'] as const).map((field) => (
                        <td key={field} className="px-5 py-3">
                          <Input
                            type={field === 'letter_grade' ? 'text' : 'number'}
                            min={field === 'score' ? '0' : field === 'max_score' ? '0.01' : undefined}
                            step={field === 'letter_grade' ? undefined : '0.01'}
                            value={drafts[student.id]?.[field] ?? ''}
                            onChange={(event) => setDrafts((current) => ({ ...current, [student.id]: { ...current[student.id], [field]: event.target.value } }))}
                            aria-label={`${field.replace('_', ' ')} for ${studentName}`}
                            className="w-24"
                          />
                        </td>
                      ))}
                      <td className="px-5 py-3">
                        <Button disabled={savingStudent === student.id} onClick={() => void saveGrade(student.id)} className="bg-emerald-800 text-white hover:bg-emerald-900">
                          {savingStudent === student.id ? 'Saving…' : 'Save grade'}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
