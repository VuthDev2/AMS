'use client'

import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { Search, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'

interface SystemUser {
  id: string
  email: string
  full_name: string
  role: string
  department: string | null
  department_id: string | null
  phone: string | null
  is_active: boolean
  created_at: string
}

interface DepartmentOption {
  id: string
  code: string
  name: string
}

const STAFF_ROLES = ['LECTURER', 'STAFF', 'ADMISSION_STAFF', 'HOD', 'ADMIN']
const STAFF_ROLE_LABELS: Record<string, string> = {
  LECTURER: 'Lecturer',
  STAFF: 'Staff',
  ADMISSION_STAFF: 'Admissions staff',
  HOD: 'Head of department',
  ADMIN: 'Administrator',
}

export default function UsersPage() {
  const [users, setUsers] = useState<SystemUser[]>([])
  const [departments, setDepartments] = useState<DepartmentOption[]>([])
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [currentRole, setCurrentRole] = useState('')
  const [updatingUser, setUpdatingUser] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadUsers = async () => {
      const supabase = createClient()
      const { data: { user }, error: authError } = await supabase.auth.getUser()
      if (authError || !user) {
        setError(authError?.message || 'Sign in to manage staff accounts.')
        setLoading(false)
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('users')
        .select('role')
        .eq('id', user.id)
        .single()
      if (profileError) {
        setError(profileError.message)
        setLoading(false)
        return
      }
      setCurrentRole(profile.role)

      const [usersResult, departmentsResult] = await Promise.all([
        supabase
          .from('users')
          .select('id, email, full_name, role, department, department_id, phone, is_active, created_at')
          .in('role', STAFF_ROLES)
          .order('created_at', { ascending: false }),
        supabase.from('departments').select('id, code, name').order('code'),
      ])

      if (usersResult.error || departmentsResult.error) {
        setError(usersResult.error?.message ?? departmentsResult.error?.message ?? 'Could not load staff accounts.')
        setLoading(false)
        return
      }

      setUsers((usersResult.data as SystemUser[]) ?? [])
      setDepartments((departmentsResult.data as DepartmentOption[]) ?? [])
      setLoading(false)
    }

    loadUsers()
  }, [])

  const updateRole = async (userId: string, role: string) => {
    setUpdatingUser(userId)
    setError(null)
    const supabase = createClient()
    const { error: updateError } = await supabase.rpc('admin_set_user_role', {
      p_user_id: userId,
      p_role: role,
    })
    if (updateError) {
      setError(updateError.message)
    } else {
      setUsers((current) => current.map((user) => user.id === userId ? { ...user, role } : user))
    }
    setUpdatingUser(null)
  }

  const toggleActive = async (userId: string, nextActive: boolean) => {
    setUpdatingUser(userId)
    setError(null)
    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('users')
      .update({ is_active: nextActive })
      .eq('id', userId)
    if (updateError) setError(updateError.message)
    else setUsers((current) => current.map((user) => user.id === userId ? { ...user, is_active: nextActive } : user))
    setUpdatingUser(null)
  }

  const changeDepartment = async (userId: string, departmentId: string) => {
    setUpdatingUser(userId)
    setError(null)
    const supabase = createClient()
    const selected = departments.find((department) => department.id === departmentId)
    const { error: updateError } = await supabase
      .from('users')
      .update({
        department_id: departmentId || null,
        department: selected ? selected.name : null,
      })
      .eq('id', userId)
    if (updateError) setError(updateError.message)
    else setUsers((current) => current.map((user) => user.id === userId
      ? { ...user, department_id: departmentId || null, department: selected ? selected.name : null }
      : user))
    setUpdatingUser(null)
  }

  const filteredUsers = users.filter((user) => {
    const haystack = `${user.full_name} ${user.email} ${STAFF_ROLE_LABELS[user.role] ?? user.role} ${user.department ?? ''}`.toLowerCase()
    return haystack.includes(filter.toLowerCase())
  })

  const roleCounts = users.reduce<Record<string, number>>((counts, user) => {
    counts[user.role] = (counts[user.role] ?? 0) + 1
    return counts
  }, {})

  if (loading) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <div className="space-y-4">
          {[1, 2, 3].map((item) => (
            <div key={item} className="h-20 rounded-lg bg-gray-200 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
      <PageHeader
        title={<LocalizedText>Staff Management</LocalizedText>}
        description="Manage lecturers, department heads, admissions staff, and administrators."
      />

      {error && <Alert variant="destructive" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertDescription>{error}</AlertDescription></Alert>}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {STAFF_ROLES.map((role) => (
          <Card key={role} className="p-4 border border-gray-200 rounded-lg">
            <p className="text-xs font-semibold text-gray-500">{STAFF_ROLE_LABELS[role]}</p>
            <p className="text-2xl font-bold text-gray-900 mt-2">{roleCounts[role] ?? 0}</p>
          </Card>
        ))}
      </div>

      <Card className="p-4 border border-gray-200 rounded-lg mb-6">
        <Label className="flex items-center gap-3">
          <Search className="h-5 w-5 text-gray-400" />
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="w-full outline-none text-sm"
            placeholder="Search staff by name, email, role, or department"
            aria-label="Search staff"
          />
        </Label>
      </Card>

      <Card className="border border-gray-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="w-full">
            <TableHeader className="bg-gray-50 border-b border-gray-200">
              <TableRow>
                <TableHead className="px-5 py-3 text-left text-sm font-semibold text-gray-900">Staff member</TableHead>
                <TableHead className="px-5 py-3 text-left text-sm font-semibold text-gray-900">Role</TableHead>
                <TableHead className="px-5 py-3 text-left text-sm font-semibold text-gray-900">Department</TableHead>
                <TableHead className="px-5 py-3 text-left text-sm font-semibold text-gray-900">Account status</TableHead>
                <TableHead className="px-5 py-3 text-left text-sm font-semibold text-gray-900">Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.map((user) => (
                <TableRow key={user.id} className="border-b border-gray-100">
                  <TableCell className="px-5 py-4">
                    <p className="font-medium text-gray-900">{user.full_name || 'Unnamed User'}</p>
                    <p className="text-xs text-gray-500">{user.email}</p>
                  </TableCell>
                  <TableCell className="px-5 py-4">
                    <Badge variant="success" className="gap-1">
                      <ShieldCheck className="h-3 w-3" />
                      {STAFF_ROLE_LABELS[user.role] ?? user.role}
                    </Badge>
                    {currentRole === 'ADMIN' && (
                      <Select
                        value={user.role}
                        disabled={updatingUser === user.id}
                        onChange={(event) => void updateRole(user.id, event.target.value)}
                        aria-label={`Change role for ${user.full_name || user.email}`}
                        className="ml-2 rounded border border-gray-300 bg-white px-2 py-1 text-xs"
                      >
                        {STAFF_ROLES.map((role) => <option key={role} value={role}>{STAFF_ROLE_LABELS[role]}</option>)}
                      </Select>
                    )}
                  </TableCell>
                  <TableCell className="px-5 py-4 text-sm text-gray-700">
                    <div className="flex flex-col gap-1">
                      <span>{user.department || 'Not assigned'}</span>
                      {currentRole === 'ADMIN' && (
                        <Select
                          value={user.department_id ?? ''}
                          disabled={updatingUser === user.id}
                          onChange={(event) => void changeDepartment(user.id, event.target.value)}
                          aria-label={`Change department for ${user.full_name || user.email}`}
                          className="rounded border border-gray-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="">Not assigned</option>
                          {departments.map((department) => (
                            <option key={department.id} value={department.id}>{department.code} · {department.name}</option>
                          ))}
                        </Select>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="px-5 py-4">
                    <div className="flex items-center gap-2">
                      <Badge variant={user.is_active ? 'success' : 'secondary'}>
                        {user.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                      {currentRole === 'ADMIN' && (
                        <Button
                          variant={user.is_active ? 'outline' : 'default'}
                          size="sm"
                          onClick={() => void toggleActive(user.id, !user.is_active)}
                          disabled={updatingUser === user.id}
                          className={user.is_active ? 'border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800' : 'bg-emerald-800 text-white hover:bg-emerald-900'}
                        >
                          {user.is_active ? 'Deactivate' : 'Activate'}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="px-5 py-4 text-xs text-gray-500">
                    Created {user.created_at ? new Date(user.created_at).toLocaleDateString() : 'N/A'}
                  </TableCell>
                </TableRow>
              ))}
              {filteredUsers.length === 0 && (
                <TableRow>
                  <TableCell className="px-5 py-10 text-center text-gray-500" colSpan={5}>
                    {filter ? 'No staff match your search.' : 'No staff accounts found.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  )
}
