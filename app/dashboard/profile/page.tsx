'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/neon/client'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  CalendarDays,
  Camera,
  CheckCircle2,
  CreditCard,
  GraduationCap,
  IdCard,
  Loader2,
  Mail,
  Pencil,
  Percent,
  Phone,
  Save,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'

interface StudentRecord {
  id: string
  student_id_number: string | null
  program: string | null
  year_level: number | null
  status: string | null
  batch: number | null
  entry_year: number | null
}

interface UserProfile {
  id: string
  email: string
  full_name: string
  role: string
  department: string
  phone: string
  photo_key: string | null
  created_at: string | null
  student: StudentRecord | null
}

interface Metrics {
  enrolledCourses: number
  cgpa: number
  outstandingBalance: number
  attendanceRate: number | null
}

const emptyMetrics: Metrics = { enrolledCourses: 0, cgpa: 0, outstandingBalance: 0, attendanceRate: null }

const statusStyles: Record<string, string> = {
  ACTIVE: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
  ON_LEAVE: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300',
  ADMITTED: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300',
  APPLICANT: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  GRADUATED: 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300',
  SUSPENDED: 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300',
  WITHDRAWN: 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300',
}

function money(value: number) {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatMonthYear(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

function statusLabel(value: string | null) {
  if (!value) return 'Unknown'
  return value.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (character) => character.toUpperCase())
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase()
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase()
}

function DetailRow({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 pt-0.5">
        <dt className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">{label}</dt>
        <dd className="mt-0.5 break-words text-sm font-medium leading-snug text-slate-900 dark:text-slate-100">{value}</dd>
      </div>
    </div>
  )
}

function SectionHeader({ icon: Icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-4 dark:border-slate-800 sm:px-6 sm:py-5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold leading-tight text-slate-900 dark:text-white sm:text-base">{title}</h2>
        <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{description}</p>
      </div>
    </div>
  )
}

function StatCard({ icon: Icon, label, value, hint }: { icon: LucideIcon; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200/70 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-4">
      <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <p className="truncate text-[10px] font-semibold uppercase tracking-[0.08em] sm:text-[11px]">{label}</p>
      </div>
      <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">{value}</p>
      {hint && <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400 sm:text-xs">{hint}</p>}
    </div>
  )
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [metrics, setMetrics] = useState<Metrics>(emptyMetrics)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoVersion, setPhotoVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [draft, setDraft] = useState({ full_name: '', phone: '', department: '' })
  const photoInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const loadProfile = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setLoading(false)
        return
      }

      const { data: userData, error: userError } = await supabase
        .from('users')
        .select('*')
        .eq('id', user.id)
        .single()

      if (userError || !userData) {
        if (userError) setError(userError.message)
        setLoading(false)
        return
      }

      let student: StudentRecord | null = null
      if (userData.role === 'STUDENT') {
        const { data: studentData } = await supabase
          .from('students')
          .select('id, student_id_number, program, year_level, status, batch, entry_year')
          .eq('user_id', user.id)
          .maybeSingle()
        if (studentData) student = studentData as StudentRecord
      }

      const nextProfile: UserProfile = {
        id: userData.id,
        email: userData.email,
        full_name: userData.full_name || '',
        role: userData.role,
        department: userData.department || '',
        phone: userData.phone || '',
        photo_key: userData.photo_key || null,
        created_at: userData.created_at || null,
        student,
      }
      setProfile(nextProfile)
      setDraft({
        full_name: nextProfile.full_name,
        phone: nextProfile.phone,
        department: nextProfile.department,
      })

      if (student) {
        try {
          const [{ count: enrollmentCount }, { data: gradeData }, { data: invoiceData }, { data: attendanceData }] =
            await Promise.all([
              supabase.from('class_enrollments').select('id', { count: 'exact', head: true }).eq('student_id', student.id).eq('status', 'ENROLLED'),
              supabase.from('course_grades').select('score, max_score').eq('student_id', student.id),
              supabase.from('fee_invoices').select('amount, payments:fee_payments(amount)').eq('student_id', student.id),
              supabase.from('attendance').select('status').eq('student_id', student.id),
            ])

          const grades = gradeData ?? []
          const score = grades.reduce((sum: number, grade: any) => sum + Number(grade.score || 0), 0)
          const possible = grades.reduce((sum: number, grade: any) => sum + Number(grade.max_score || 0), 0)
          const cgpa = possible > 0 ? (score / possible) * 4 : 0

          const outstanding = (invoiceData ?? []).reduce((sum: number, invoice: any) => {
            const paid = (invoice.payments ?? []).reduce((total: number, payment: any) => total + Number(payment.amount || 0), 0)
            return sum + Math.max(0, Number(invoice.amount || 0) - paid)
          }, 0)

          const attendanceRecords = attendanceData ?? []
          const attended = attendanceRecords.filter((record: any) => record.status === 'PRESENT' || record.status === 'LATE').length
          const attendanceRate = attendanceRecords.length > 0 ? (attended / attendanceRecords.length) * 100 : null

          setMetrics({
            enrolledCourses: enrollmentCount ?? 0,
            cgpa: Number.isFinite(cgpa) ? cgpa : 0,
            outstandingBalance: outstanding,
            attendanceRate,
          })
        } catch {
          // Metrics are supplementary; keep the profile usable if a query fails.
        }
      }

      setLoading(false)
    }

    void loadProfile()
  }, [])

  const handleSave = async () => {
    if (!profile) return
    if (!draft.full_name.trim()) {
      setError('Full name is required.')
      return
    }

    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()

    const { error: updateError } = await supabase
      .from('users')
      .update({
        full_name: draft.full_name.trim(),
        phone: draft.phone.trim() || null,
        department: draft.department.trim() || null,
      })
      .eq('id', profile.id)

    if (updateError) {
      setError(updateError.message)
      setSaving(false)
      return
    }

    setProfile((current) => current ? {
      ...current,
      full_name: draft.full_name.trim(),
      phone: draft.phone.trim(),
      department: draft.department.trim(),
    } : current)
    setMessage('Profile updated.')
    setEditing(false)
    setSaving(false)
  }

  const handleCancel = () => {
    if (profile) {
      setDraft({ full_name: profile.full_name, phone: profile.phone, department: profile.department })
    }
    setEditing(false)
    setError(null)
  }

  const handlePhotoSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPEG, PNG, or WebP image.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Photos must be 5 MB or smaller.')
      return
    }

    setPhotoBusy(true)
    setError(null)
    setMessage(null)
    const body = new FormData()
    body.append('file', file)

    try {
      const response = await fetch('/api/profile-photo', { method: 'POST', body })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(payload.error ?? 'Photo upload failed. Please try again.')
      } else {
        setProfile((current) => current ? { ...current, photo_key: payload.key } : current)
        setPhotoVersion((version) => version + 1)
        setMessage('Profile photo updated.')
      }
    } catch {
      setError('Photo upload failed. Please try again.')
    } finally {
      setPhotoBusy(false)
    }
  }

  const handleRemovePhoto = async () => {
    setPhotoBusy(true)
    setError(null)
    setMessage(null)
    try {
      const response = await fetch('/api/profile-photo', { method: 'DELETE' })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(payload.error ?? 'Photo could not be removed.')
      } else {
        setProfile((current) => current ? { ...current, photo_key: null } : current)
        setMessage('Profile photo removed.')
      }
    } catch {
      setError('Photo could not be removed.')
    } finally {
      setPhotoBusy(false)
    }
  }

  const photoUrl = profile?.photo_key
    ? `/api/profile-photo?key=${encodeURIComponent(profile.photo_key)}&v=${photoVersion}`
    : null

  if (loading) {
    return (
      <div className="w-full px-4 py-5 sm:px-7 sm:py-9 lg:px-10 xl:px-12" aria-label="Loading profile">
        <div className="mb-8 space-y-3">
          <div className="h-3 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-8 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-72 max-w-full animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
        </div>
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((key) => (
            <div key={key} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          ))}
        </div>
        <div className="mt-4 sm:mt-5 grid gap-4 sm:gap-5 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      </div>
    )
  }

  return (
    <div className="w-full px-4 py-5 sm:px-7 sm:py-9 lg:px-10 xl:px-12">
      <div className="mb-4 sm:mb-6">
        <div className="flex items-start justify-between gap-3 sm:items-end sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-green-700 dark:text-green-400 sm:text-xs">
              Account
            </p>
            <h1 className="text-[26px] font-bold leading-tight tracking-tight text-slate-950 dark:text-white sm:text-3xl">
              <LocalizedText>My Profile</LocalizedText>
            </h1>
          </div>
          {profile && !editing && (
            <Button
              onClick={() => {
                setEditing(true)
                setError(null)
                setMessage(null)
              }}
              className="h-9 shrink-0 gap-1.5 rounded-lg bg-green-700 px-3 text-sm text-white shadow-sm hover:bg-green-800 sm:h-10 sm:rounded-xl sm:px-4"
            >
              <Pencil className="size-4" aria-hidden="true" />
              Edit<span className="hidden sm:inline">&nbsp;profile</span>
            </Button>
          )}
        </div>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400 sm:mt-2">
          Photo, contact details, and academic record in one place.
        </p>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert variant="success" className="mb-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-200">
          <AlertDescription className="flex items-center gap-2">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            {message}
          </AlertDescription>
        </Alert>
      )}

      {!profile && (
        <Card className="rounded-2xl p-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <UserRound className="size-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">Profile unavailable</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sign in again to view your account information.
          </p>
        </Card>
      )}

      {profile && (
        <>
          {/* Identity card */}
          <Card className="overflow-hidden rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800">
            <div className="relative h-24 overflow-hidden bg-gradient-to-r from-emerald-950 via-green-800 to-teal-700 sm:h-32">
              <div className="absolute -right-10 -top-16 size-56 rounded-full border border-white/10" />
              <div className="absolute right-24 top-10 size-32 rounded-full border border-white/10" />
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.12),transparent_60%)]" />
            </div>

            <div className="relative px-4 pb-5 sm:px-8 sm:pb-6">
              <div className="absolute -top-10 left-4 z-10 shrink-0 sm:-top-14 sm:left-8">
                <div className="relative">
                  <div className="flex size-20 items-center justify-center overflow-hidden rounded-xl border-[3px] border-white bg-emerald-50 text-xl font-bold uppercase text-emerald-800 shadow-lg dark:border-slate-900 dark:bg-emerald-950 dark:text-emerald-300 sm:size-28 sm:rounded-2xl sm:border-4 sm:text-3xl">
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={`${profile.full_name || 'Profile'} photo`}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      initials(profile.full_name)
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={photoBusy}
                    aria-label={photoUrl ? 'Change profile photo' : 'Upload profile photo'}
                    className="absolute -bottom-2 -right-2 flex size-8 items-center justify-center rounded-full border border-slate-200 bg-white text-emerald-800 shadow-sm transition-colors hover:bg-emerald-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-emerald-300 dark:hover:bg-slate-700"
                  >
                    {photoBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={handlePhotoSelected}
              />

              <div className="flex flex-col gap-3 pt-12 sm:flex-row sm:items-end sm:justify-between sm:gap-4 sm:pt-16">
                <div className="flex min-w-0 items-start gap-4">
                  <div className="hidden shrink-0 sm:block sm:w-28" aria-hidden="true" />
                  <div className="min-w-0 pb-1">
                    <h2 className="truncate text-lg font-bold tracking-tight text-slate-950 dark:text-white sm:text-2xl">
                      {profile.full_name || 'Name not set'}
                    </h2>
                    <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400">
                      <Mail className="size-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{profile.email}</span>
                    </p>
                    {profile.student?.student_id_number && (
                      <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <IdCard className="size-3.5 shrink-0" aria-hidden="true" />
                        {profile.student.student_id_number}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pb-0.5 sm:gap-2 sm:pb-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300 sm:px-3 sm:py-1.5 sm:text-[11px] sm:tracking-wide">
                    <ShieldCheck className="size-3.5" aria-hidden="true" />
                    {profile.role.toLowerCase()}
                  </span>
                  {profile.student && (
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] sm:px-3 sm:py-1.5 sm:text-[11px] sm:tracking-wide ${statusStyles[profile.student.status ?? ''] ?? statusStyles.APPLICANT}`}>
                      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                      {statusLabel(profile.student.status)}
                    </span>
                  )}
                  {photoUrl && (
                    <button
                      type="button"
                      onClick={handleRemovePhoto}
                      disabled={photoBusy}
                      className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-slate-500 transition-colors hover:text-red-700 disabled:opacity-60 dark:text-slate-400 dark:hover:text-red-300 sm:py-1.5"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Remove photo
                    </button>
                  )}
                </div>
              </div>

              {profile.student && (
                <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-3 text-xs font-medium text-slate-600 dark:border-slate-800 dark:text-slate-300 sm:mt-6 sm:pt-5 sm:text-sm">
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    {profile.student.program || 'Program not set'}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span>{profile.student.year_level ? `Year ${profile.student.year_level}` : 'Year not set'}</span>
                  {profile.student.batch && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                      <span>Batch {profile.student.batch}</span>
                    </>
                  )}
                </p>
              )}
            </div>
          </Card>

          {/* Student metrics */}
          {profile.student && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:mt-5 sm:gap-3 lg:grid-cols-4">
              <StatCard
                icon={GraduationCap}
                label="CGPA"
                value={metrics.cgpa.toFixed(2)}
                hint={metrics.cgpa >= 2 ? 'Good standing' : metrics.cgpa > 0 ? 'At risk' : 'No grades yet'}
              />
              <StatCard icon={BookOpen} label="Courses" value={String(metrics.enrolledCourses)} hint="Enrolled this term" />
              <StatCard
                icon={Percent}
                label="Attendance"
                value={metrics.attendanceRate === null ? '—' : `${Math.round(metrics.attendanceRate)}%`}
                hint="Sessions attended"
              />
              <StatCard
                icon={CreditCard}
                label="Outstanding"
                value={`$${money(metrics.outstandingBalance)}`}
                hint={metrics.outstandingBalance > 0 ? 'Balance due' : 'Paid in full'}
              />
            </div>
          )}

          {editing ? (
            <Card className="mt-4 rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800 sm:mt-5">
              <SectionHeader icon={Pencil} title="Edit your details" description="Keep your contact information up to date." />
              <div className="grid gap-x-6 gap-y-4 px-4 py-5 sm:grid-cols-2 sm:gap-y-5 sm:px-7 sm:py-6">
                <Label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Full name
                  <Input
                    autoComplete="name"
                    value={draft.full_name}
                    onChange={(event) => setDraft({ ...draft, full_name: event.target.value })}
                    className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </Label>
                <Label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Email address
                  <Input
                    type="email"
                    value={profile.email}
                    readOnly
                    disabled
                    className="mt-2 h-11 w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400"
                  />
                  <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-slate-400">
                    Institution email changes are handled by the registrar.
                  </span>
                </Label>
                <Label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Phone number
                  <Input
                    autoComplete="tel"
                    type="tel"
                    value={draft.phone}
                    onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
                    placeholder="+855 12 345 678"
                    className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </Label>
                <Label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Department
                  <Input
                    value={draft.department}
                    onChange={(event) => setDraft({ ...draft, department: event.target.value })}
                    className="mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </Label>
                {profile.student && (
                  <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600 sm:col-span-2 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-400">
                    Academic records — student ID, program, year level, batch, and status — are maintained by the registrar.
                    Contact student affairs if any of these details need to change.
                  </p>
                )}
              </div>
              <div className="flex flex-col-reverse gap-2.5 border-t border-slate-100 px-4 py-4 dark:border-slate-800 sm:flex-row sm:justify-end sm:gap-3 sm:px-7">
                <Button onClick={handleCancel} variant="outline" className="h-10 rounded-xl px-4">
                  <X className="size-4" aria-hidden="true" />
                  Cancel
                </Button>
                <Button
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="h-10 gap-2 rounded-xl bg-green-700 px-4 text-white hover:bg-green-800"
                >
                  {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
                  {saving ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </Card>
          ) : (
            <div className="mt-4 grid gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-2">
              <Card className="rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800">
                <SectionHeader icon={UserRound} title="Personal information" description="Your contact details" />
                <dl className="grid gap-x-5 gap-y-4 px-4 py-5 sm:gap-y-6 sm:px-6 sm:py-6">
                  <DetailRow icon={UserRound} label="Full name" value={profile.full_name || 'Not provided'} />
                  <DetailRow icon={Mail} label="Email address" value={profile.email || 'Not provided'} />
                  <DetailRow icon={Phone} label="Phone number" value={profile.phone || 'Not provided'} />
                  <DetailRow icon={Building2} label="Department" value={profile.department || 'Not provided'} />
                  <DetailRow icon={CalendarDays} label="Member since" value={formatMonthYear(profile.created_at)} />
                </dl>
              </Card>

              {profile.student ? (
                <Card className="rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800">
                  <SectionHeader icon={GraduationCap} title="Academic record" description="Your official student record" />
                  <dl className="grid gap-x-5 gap-y-4 px-4 py-5 sm:grid-cols-2 sm:gap-y-6 sm:px-6 sm:py-6">
                    <DetailRow icon={IdCard} label="Student ID" value={profile.student.student_id_number || 'Not provided'} />
                    <DetailRow icon={GraduationCap} label="Program" value={profile.student.program || 'Not provided'} />
                    <DetailRow icon={CalendarDays} label="Year level" value={profile.student.year_level ? `Year ${profile.student.year_level}` : 'Not set'} />
                    <DetailRow icon={CalendarDays} label="Entry year" value={profile.student.entry_year ? String(profile.student.entry_year) : 'Not set'} />
                    <DetailRow icon={ShieldCheck} label="Enrollment status" value={statusLabel(profile.student.status)} />
                    <DetailRow icon={UserRound} label="Batch" value={profile.student.batch ? `Batch ${profile.student.batch}` : 'Not set'} />
                  </dl>
                </Card>
              ) : (
                <Card className="rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800">
                  <SectionHeader icon={ShieldCheck} title="Account & access" description="Your institution role" />
                  <dl className="grid gap-x-5 gap-y-4 px-4 py-5 sm:gap-y-6 sm:px-6 sm:py-6">
                    <DetailRow icon={ShieldCheck} label="Account role" value={statusLabel(profile.role)} />
                    <DetailRow icon={Building2} label="Department" value={profile.department || 'Not provided'} />
                    <DetailRow icon={CalendarDays} label="Member since" value={formatMonthYear(profile.created_at)} />
                  </dl>
                  <p className="border-t border-slate-100 px-5 py-4 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:px-6">
                    Role and permission changes are managed by your system administrator.
                  </p>
                </Card>
              )}

              {profile.student && (
                <Card className="rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800">
                  <SectionHeader icon={CreditCard} title="Fees & payments" description="Your current balance" />
                  <div className="px-4 py-5 sm:px-6 sm:py-6">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">Outstanding balance</p>
                    <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">${money(metrics.outstandingBalance)}</p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {metrics.outstandingBalance > 0 ? 'Settle invoices before the end of the term.' : 'All invoices are paid.'}
                    </p>
                    <Link
                      href="/dashboard/fees"
                      className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-green-700 px-4 text-sm font-medium text-white hover:bg-green-800 sm:inline-flex sm:w-auto"
                    >
                      View fees & payments
                      <ArrowUpRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </Card>
              )}

              {profile.student && (
                <Card className="rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800">
                  <SectionHeader icon={BookOpen} title="Quick links" description="Jump to your academic tools" />
                  <div className="flex flex-wrap gap-2 px-4 py-5 sm:px-6 sm:py-6">
                    {[
                      { href: '/dashboard/courses', label: 'Courses' },
                      { href: '/dashboard/timetable', label: 'Timetable' },
                      { href: '/dashboard/grades', label: 'Grades' },
                      { href: '/dashboard/attendance', label: 'Attendance' },
                      { href: '/dashboard/degree-progress', label: 'Degree progress' },
                      { href: '/dashboard/registration', label: 'Registration' },
                    ].map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="inline-flex min-h-[40px] items-center rounded-xl bg-slate-100 px-3.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
