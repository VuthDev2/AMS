'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  GraduationCap,
  IdCard,
  Layers,
  Mail,
  Phone,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { Card } from '@/components/ui/card'
import { createClient } from '@/lib/neon/client'
import { firstRelation, type Relationship } from '@/lib/neon/relations'
import { Alert, AlertDescription } from '@/components/ui/alert'

interface StudentProfile {
  id: string
  student_id_number: string | null
  program: string | null
  year_level: number | null
  batch: number | null
  entry_year: number | null
  status: string
  user: Relationship<{
    full_name: string
    email: string
    phone: string | null
    department: string | null
  }>
}

function ProfileDetail({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon
  label: string
  value: string
}) {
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

function statusStyle(status: string) {
  switch (status.toUpperCase()) {
    case 'ACTIVE':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
    case 'GRADUATED':
      return 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300'
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
  }
}

export default function StudentProfilePage() {
  const { id } = useParams<{ id: string }>()
  const [student, setStudent] = useState<StudentProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadStudent = async () => {
      setLoading(true)
      setError(null)
      const supabase = createClient()
      const { data, error: queryError } = await supabase
        .from('students')
        .select('id, student_id_number, program, year_level, batch, entry_year, status, user:users(full_name, email, phone, department)')
        .eq('id', id)
        .maybeSingle()

      if (queryError) {
        setError(queryError.message)
      } else {
        setStudent(data as StudentProfile | null)
      }
      setLoading(false)
    }

    void loadStudent()
  }, [id])

  const user = firstRelation(student?.user)
  const displayName = user?.full_name?.trim() || 'Student profile'

  return (
    <div className="w-full px-4 py-5 sm:px-7 sm:py-9 lg:px-10 xl:px-12">
      <Link
        href="/dashboard/students"
        className="mb-4 inline-flex items-center gap-2 rounded-lg text-sm font-medium text-slate-600 transition-colors hover:text-green-800 sm:mb-6 dark:text-slate-400 dark:hover:text-green-300"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to students
      </Link>

      <div className="mb-4 sm:mb-7">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-green-700 dark:text-green-400 sm:text-xs">
          Student records
        </p>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-slate-950 dark:text-white sm:text-3xl">Student profile</h1>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 sm:mt-2">
          Personal and academic details for this student.
        </p>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <AlertDescription>Could not load this student profile: {error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="space-y-4 sm:space-y-6" aria-label="Loading student profile">
          <div className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
            <div className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
            <div className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          </div>
        </div>
      ) : student ? (
        <>
          <Card className="overflow-hidden rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800">
            <div className="relative h-24 overflow-hidden bg-gradient-to-r from-emerald-950 via-green-800 to-teal-700 sm:h-28">
              <div className="absolute -right-8 -top-20 size-64 rounded-full border border-white/10" />
              <div className="absolute right-20 top-14 size-40 rounded-full border border-white/10" />
            </div>
            <div className="flex flex-col gap-4 px-4 py-5 sm:flex-row sm:items-center sm:gap-5 sm:px-8 sm:py-7">
              <div className="flex size-[76px] shrink-0 items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50 text-2xl font-bold uppercase text-emerald-800 shadow-sm dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
                {displayName.charAt(0) || '?'}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="break-words text-xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-2xl">
                  {displayName}
                </h2>
                <p className="mt-1 flex min-w-0 items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                  <Mail className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{user?.email || 'No email linked'}</span>
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Student ID: {student.student_id_number || 'Not assigned'}
                </p>
              </div>
              <span className={`inline-flex w-fit items-center rounded-full border px-3.5 py-2 text-xs font-semibold uppercase tracking-wide ${statusStyle(student.status)}`}>
                {student.status.toLowerCase()}
              </span>
            </div>
          </Card>

          <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 lg:grid-cols-2">
            <Card className="rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800">
              <div className="border-b border-slate-100 px-4 py-4 dark:border-slate-800 sm:px-6 sm:py-5">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-green-50 text-green-700 dark:bg-green-950/50 dark:text-green-300">
                    <UserRound className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white sm:text-base">Personal information</h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Contact and department</p>
                  </div>
                </div>
              </div>
              <dl className="grid gap-x-6 gap-y-4 px-4 py-5 sm:gap-y-7 sm:px-6 sm:py-6">
                <ProfileDetail icon={UserRound} label="Full name" value={displayName} />
                <ProfileDetail icon={Mail} label="Email address" value={user?.email || 'Not provided'} />
                <ProfileDetail icon={Phone} label="Phone number" value={user?.phone || 'Not provided'} />
                <ProfileDetail icon={Building2} label="Department" value={user?.department || 'Not provided'} />
              </dl>
            </Card>

            <Card className="rounded-2xl border-slate-200/80 shadow-sm dark:border-slate-800">
              <div className="border-b border-slate-100 px-4 py-4 dark:border-slate-800 sm:px-6 sm:py-5">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                    <GraduationCap className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-[15px] font-semibold text-slate-900 dark:text-white sm:text-base">Academic information</h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Program and enrollment</p>
                  </div>
                </div>
              </div>
              <dl className="grid gap-x-6 gap-y-4 px-4 py-5 sm:gap-y-7 sm:px-6 sm:py-6">
                <ProfileDetail icon={IdCard} label="Student ID" value={student.student_id_number || 'Not assigned'} />
                <ProfileDetail icon={GraduationCap} label="Program / major" value={student.program || 'Not assigned'} />
                <ProfileDetail
                  icon={CalendarDays}
                  label="Year of study"
                  value={
                    student.year_level
                      ? `Year ${student.year_level}`
                      : student.entry_year
                        ? String(student.entry_year)
                        : 'Not set'
                  }
                />
                <ProfileDetail
                  icon={Layers}
                  label="Batch"
                  value={student.batch ? `Batch ${student.batch}` : 'Not assigned'}
                />
                <ProfileDetail icon={Building2} label="Enrollment status" value={student.status.toLowerCase()} />
              </dl>
            </Card>
          </div>
        </>
      ) : !error ? (
        <Card className="rounded-2xl p-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <UserRound className="size-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">Student not found</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            This student record may have been removed or may not be available to your account.
          </p>
        </Card>
      ) : null}
    </div>
  )
}
