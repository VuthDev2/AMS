'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/neon/client'
import { Card } from '@/components/ui/card'
import { BookOpen, CalendarDays, GraduationCap, Target, TrendingUp } from 'lucide-react'
import { LocalizedText } from '@/components/providers/app-preferences'
import { firstRelation, type Relationship } from '@/lib/neon/relations'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Label } from '@/components/ui/label'

interface Requirement {
  id: string
  course_code: string
  course_name: string | null
  credits: number
  required: boolean
}

interface GradeRow {
  score: number
  max_score: number
  course: Relationship<{ course_code: string; credits: number }>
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

export default function DegreeProgressPage() {
  const [role, setRole] = useState('')
  const [requirements, setRequirements] = useState<Requirement[]>([])
  const [grades, setGrades] = useState<GradeRow[]>([])
  const [program, setProgram] = useState('')
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // what-if inputs
  const [whatIfCredits, setWhatIfCredits] = useState('3')
  const [whatIfGrade, setWhatIfGrade] = useState('4')
  const [currentCgpa, setCurrentCgpa] = useState(0)
  const [currentCredits, setCurrentCredits] = useState(0)

  useEffect(() => {
    const load = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setError('Sign in to view degree progress.'); setLoading(false); return }
      const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
      if (!profile) { setLoading(false); return }
      setRole(profile.role)
      if (profile.role !== 'STUDENT') { setLoading(false); return }

      const { data: termData } = await supabase
        .from('academic_terms')
        .select('name, starts_on, ends_on')
        .eq('is_current', true)
        .maybeSingle()
      if (termData) setTerm(termData as AcademicTerm)

      const { data: student } = await supabase.from('students').select('id, program').eq('user_id', user.id).single()
      if (!student) { setLoading(false); return }
      setProgram(student.program || '')
      const { data: reqData } = await supabase.from('degree_requirements').select('id, course_code, course_name, credits, required').eq('program', student.program || '')
      setRequirements((reqData as Requirement[]) ?? [])

      const { data: gradeData } = await supabase.from('course_grades').select('score, max_score, course:classes(course_code, credits)').eq('student_id', student.id)
      const gradeRows = (gradeData as GradeRow[]) ?? []
      setGrades(gradeRows)

      let credits = 0
      let points = 0
      for (const grade of gradeRows) {
        const pct = Number(grade.max_score) > 0 ? (Number(grade.score) / Number(grade.max_score)) * 100 : 0
        if (pct >= 60) {
          const c = Number(firstRelation(grade.course)?.credits ?? 3)
          const gp = pct >= 90 ? 4 : pct >= 80 ? 3 : pct >= 70 ? 2 : 1
          credits += c
          points += gp * c
        }
      }
      setCurrentCredits(credits)
      setCurrentCgpa(credits ? points / credits : 0)
      setLoading(false)
    }
    void load()
  }, [])

  const earnedCredits = useMemo(() => {
    const completed = new Set(grades.filter((g) => (Number(g.max_score) > 0 ? (Number(g.score) / Number(g.max_score)) * 100 : 0) >= 60).map((g) => firstRelation(g.course)?.course_code))
    return requirements.filter((r) => completed.has(r.course_code)).reduce((sum, r) => sum + Number(r.credits), 0)
  }, [grades, requirements])

  const totalRequired = requirements.reduce((sum, r) => sum + Number(r.credits), 0)
  const whatIfResult = useMemo(() => {
    const c = Number(whatIfCredits)
    const g = Number(whatIfGrade)
    if (!Number.isFinite(c) || !Number.isFinite(g) || c <= 0) return null
    const newCredits = currentCredits + c
    const newPoints = currentCgpa * currentCredits + g * c
    return newCredits ? newPoints / newCredits : 0
  }, [currentCredits, currentCgpa, whatIfCredits, whatIfGrade])

  const completion = totalRequired ? Math.round((earnedCredits / totalRequired) * 100) : 0
  const statCards = [
    { label: 'Credits earned', value: earnedCredits, helper: `of ${totalRequired} required credits`, icon: GraduationCap },
    { label: 'Programme completion', value: `${completion}%`, helper: `${Math.max(totalRequired - earnedCredits, 0)} credits remaining`, icon: Target },
    { label: 'Current CGPA', value: currentCgpa.toFixed(2), helper: 'Based on completed courses', icon: TrendingUp },
    { label: 'Courses on record', value: grades.length, helper: 'Graded course enrolments', icon: BookOpen },
  ]

  if (loading) return <div className="w-full px-4 py-5 text-gray-600 sm:p-8 dark:text-slate-400"><Spinner className="mr-2 inline-block align-middle" /> Loading degree progress…</div>

  if (role !== 'STUDENT') return <div className="w-full px-4 py-5 sm:p-6"><Card className="p-8 text-center text-gray-700 dark:text-slate-200">Degree progress is available to students.</Card></div>

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Degree Progress</LocalizedText>}
        description={`Programme: ${program || 'Not set'} · Track completed credits and project your CGPA.`}
      />

      {error && <Alert variant="destructive" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertDescription>{error}</AlertDescription></Alert>}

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

      <div className="mt-4 sm:mt-6 mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Programme requirements</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{requirements.length} courses in the degree plan</p>
        </div>
      </div>

      {requirements.length > 0 && (
        <Card className="mt-4 overflow-hidden">
          <Table className="w-full text-left text-sm">
            <TableHeader className="bg-gray-50 dark:bg-slate-800/60 text-gray-600 dark:text-slate-400">
              <TableRow>
                <TableHead className="px-4 py-3 font-semibold">Course</TableHead>
                <TableHead className="px-4 py-3 font-semibold">Name</TableHead>
                <TableHead className="px-4 py-3 font-semibold">Credits</TableHead>
                <TableHead className="px-4 py-3 font-semibold">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requirements.map((req) => {
                const completed = grades.some((g) => firstRelation(g.course)?.course_code === req.course_code && (Number(g.max_score) > 0 ? (Number(g.score) / Number(g.max_score)) * 100 : 0) >= 60)
                return (
                  <TableRow key={req.id} className="border-t border-gray-100">
                    <TableCell className="px-4 py-3 font-medium">{req.course_code}</TableCell>
                    <TableCell className="px-4 py-3">{req.course_name || '—'}</TableCell>
                    <TableCell className="px-4 py-3">{req.credits}</TableCell>
                    <TableCell className="px-4 py-3">{completed ? <span className="text-green-700 dark:text-green-400 font-medium">Completed</span> : <span className="text-gray-500 dark:text-slate-500">Pending</span>}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      {requirements.length === 0 && (
        <Card className="mt-4 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No requirements set for this programme</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Degree requirements will appear here once the curriculum is configured.</p>
        </Card>
      )}

      <Card className="mt-4 sm:mt-6 p-4 sm:p-6">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CalendarDays className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">What-if CGPA calculator</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Estimate your standing after additional credits.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Label className="text-sm font-medium text-gray-700 dark:text-slate-200">
            Additional credits
            <Input value={whatIfCredits} onChange={(e) => setWhatIfCredits(e.target.value)} type="number" min="1" className="mt-2 w-full rounded-lg border border-gray-300 dark:border-slate-700 px-3 py-2" />
          </Label>
          <Label className="text-sm font-medium text-gray-700 dark:text-slate-200">
            Expected grade points (0-4)
            <Input value={whatIfGrade} onChange={(e) => setWhatIfGrade(e.target.value)} type="number" min="0" max="4" step="0.01" className="mt-2 w-full rounded-lg border border-gray-300 dark:border-slate-700 px-3 py-2" />
          </Label>
          <div className="flex items-end">
            <div className="w-full rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 dark:border-emerald-900 dark:bg-emerald-950/30">
              <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-800 dark:text-emerald-300">Projected CGPA</p>
              <p className="mt-1 text-2xl font-semibold text-emerald-900 dark:text-emerald-200">{whatIfResult !== null ? whatIfResult.toFixed(2) : '—'}</p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}
