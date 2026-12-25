'use client'

import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { createClient } from '@/lib/neon/client'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { Users, BookOpen, TrendingUp, AlertCircle } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'

interface ClassRow {
  id: string
  course_code: string
  course_name: string
  semester: string
  capacity: number
  enrolled: number
  avgAttendance: number
}

export default function ClassesPage() {
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadClasses = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setLoading(false)
        return
      }

      const { data: lecturer } = await supabase
        .from('lecturers')
        .select('id')
        .eq('user_id', user.id)
        .single()

      if (!lecturer) {
        setLoading(false)
        return
      }

      const { data: classData, error: classError } = await supabase
        .from('classes')
        .select('id, course_code, course_name, semester, capacity')
        .eq('lecturer_id', lecturer.id)
        .order('semester', { ascending: false })

      if (classError) {
        setError(classError.message)
        setLoading(false)
        return
      }

      const classRows = (classData as any[]) ?? []
      if (classRows.length === 0) {
        setClasses([])
        setLoading(false)
        return
      }

      const classIds = classRows.map((row) => row.id)

      const [{ data: enrollments }, { data: reports }] = await Promise.all([
        supabase
          .from('class_enrollments')
          .select('class_id')
          .in('class_id', classIds)
          .eq('status', 'ENROLLED'),
        supabase
          .from('attendance_reports')
          .select('class_id, percentage')
          .in('class_id', classIds),
      ])

      const enrollmentCounts = new Map<string, number>()
      ;(enrollments ?? []).forEach((row: any) => {
        enrollmentCounts.set(row.class_id, (enrollmentCounts.get(row.class_id) ?? 0) + 1)
      })

      const attendanceSums = new Map<string, { total: number; count: number }>()
      ;(reports ?? []).forEach((row: any) => {
        const current = attendanceSums.get(row.class_id) ?? { total: 0, count: 0 }
        current.total += Number(row.percentage || 0)
        current.count += 1
        attendanceSums.set(row.class_id, current)
      })

      const formatted: ClassRow[] = classRows.map((row) => {
        const sum = attendanceSums.get(row.id)
        return {
          id: row.id,
          course_code: row.course_code,
          course_name: row.course_name,
          semester: row.semester,
          capacity: row.capacity,
          enrolled: enrollmentCounts.get(row.id) ?? 0,
          avgAttendance: sum && sum.count > 0 ? Math.round(sum.total / sum.count) : 0,
        }
      })

      setClasses(formatted)
      setLoading(false)
    }

    void loadClasses()
  }, [])

  const enrollmentData = classes.map((cls) => ({
    name: cls.course_code,
    enrolled: cls.enrolled,
    capacity: cls.capacity,
  }))

  const attendanceData = classes.map((cls) => ({
    name: cls.course_code,
    attendance: cls.avgAttendance,
  }))

  if (loading) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <div className="space-y-4">
          {[1, 2, 3].map((item) => (
            <div key={item} className="h-24 rounded-lg bg-gray-200 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <Alert variant="destructive" className="border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertDescription>{error}</AlertDescription></Alert>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-5 sm:px-6 lg:px-8">
      <PageHeader title={<LocalizedText>My Classes</LocalizedText>} description="Manage your classes, mark attendance, and review student leaves" />

      <div className="grid grid-cols-2 gap-3 mb-4 sm:gap-6 sm:mb-8 md:grid-cols-2 lg:grid-cols-4">
        <Card className="border-0 shadow-sm bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600 sm:text-sm">Total Classes</h3>
            <BookOpen className="h-5 w-5 text-green-700" />
          </div>
          <span className="text-2xl font-bold text-gray-900 sm:text-3xl">{classes.length}</span>
        </Card>

        <Card className="border-0 shadow-sm bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600 sm:text-sm">Total Students</h3>
            <Users className="h-5 w-5 text-green-700" />
          </div>
          <span className="text-2xl font-bold text-gray-900 sm:text-3xl">{classes.reduce((sum, c) => sum + c.enrolled, 0)}</span>
        </Card>

        <Card className="border-0 shadow-sm bg-white p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600 sm:text-sm">Avg Attendance</h3>
            <TrendingUp className="h-5 w-5 text-purple-500" />
          </div>
          <span className="text-2xl font-bold text-gray-900 sm:text-3xl">
            {classes.length ? Math.round(classes.reduce((sum, c) => sum + c.avgAttendance, 0) / classes.length) : 0}%
          </span>
        </Card>
      </div>

      {classes.length > 0 && (
        <Card className="border-0 shadow-sm bg-white p-6 mb-4 sm:mb-8">
          <h2 className="text-lg font-semibold text-gray-900 mb-6">Class Enrollment Overview</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={enrollmentData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="name" stroke="#6b7280" style={{ fontSize: '12px' }} />
              <YAxis stroke="#6b7280" style={{ fontSize: '12px' }} />
              <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px' }} />
              <Legend />
              <Bar dataKey="enrolled" fill="#3b82f6" />
              <Bar dataKey="capacity" fill="#e5e7eb" />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {classes.length > 0 && (
        <Card className="border-0 shadow-sm bg-white p-6 mb-4 sm:mb-8">
          <h2 className="text-lg font-semibold text-gray-900 mb-6">Average Attendance by Class</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={attendanceData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="name" stroke="#6b7280" style={{ fontSize: '12px' }} />
              <YAxis domain={[0, 100]} stroke="#6b7280" style={{ fontSize: '12px' }} />
              <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: '8px' }} />
              <Bar dataKey="attendance" fill="#8b5cf6" name="Avg Attendance %" />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {classes.length === 0 ? (
        <Card className="border-0 shadow-sm bg-white p-12 text-center rounded-xl">
          <p className="text-gray-600 text-lg">No classes assigned to your account.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {classes.map((cls) => (
            <Card key={cls.id} className="border-0 shadow-sm hover:shadow-lg transition-shadow bg-white overflow-hidden">
              <div className="p-4 sm:p-6">
                <div className="mb-4">
                  <p className="text-sm font-bold text-green-700 uppercase tracking-wider">{cls.course_code}</p>
                  <h3 className="text-lg font-semibold text-gray-900 mt-2">{cls.course_name}</h3>
                  <p className="text-xs text-gray-500 mt-1">{cls.semester}</p>
                </div>

                <div className="space-y-3 mb-6 py-4 border-y border-gray-100">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600">Enrollment</span>
                    <span className="font-semibold text-gray-900">{cls.enrolled}/{cls.capacity}</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-green-700 h-2 rounded-full transition-all"
                      style={{ width: `${cls.capacity ? (cls.enrolled / cls.capacity) * 100 : 0}%` }}
                    />
                  </div>

                  <div className="flex justify-between items-center pt-2">
                    <span className="text-sm text-gray-600">Avg Attendance</span>
                    <span className="font-semibold text-gray-900">{cls.avgAttendance}%</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Button className="w-full bg-green-700 hover:bg-green-700 text-white text-sm" asChild>
                    <Link href={`/dashboard/mark-attendance?class=${cls.id}`}>
                      Mark Attendance
                    </Link>
                  </Button>
                  <Button className="w-full bg-green-700 hover:bg-green-700 text-white text-sm" asChild>
                    <Link href="/dashboard/leave-reviews">
                      Review Leaves
                    </Link>
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
