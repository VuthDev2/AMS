'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Download } from 'lucide-react'
import { firstRelation, type Relationship } from '@/lib/neon/relations'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { PageHeader } from '@/components/ui/page-header'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Label } from '@/components/ui/label'

interface AuditUser {
  full_name: string
  email: string
}

interface AuditEntry {
  id: string
  action: string
  table_name: string
  record_id: string | null
  user_id: string | null
  created_at: string
  users?: Relationship<AuditUser>
}

function csvCell(value: string | null | undefined) {
  return `"${(value ?? '').replaceAll('"', '""')}"`
}

export default function AuditLogPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState('')
  const [tableFilter, setTableFilter] = useState('')
  const [userFilter, setUserFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  useEffect(() => {
    const load = async () => {
      const supabase = createClient()
      const { data: { user }, error: authError } = await supabase.auth.getUser()
      if (authError || !user) {
        setError(authError?.message ?? 'Sign in to view the audit log.')
        setLoading(false)
        return
      }
      const { data: profile, error: profileError } = await supabase.from('users').select('role').eq('id', user.id).single()
      if (profileError || !profile) {
        setError(profileError?.message ?? 'Your user profile could not be found.')
        setLoading(false)
        return
      }
      setRole(profile.role)
      if (profile.role !== 'ADMIN') {
        setLoading(false)
        return
      }

      const { data, error: queryError } = await supabase
        .from('audit_log')
        .select('id, action, table_name, record_id, user_id, created_at, users:user_id(full_name, email)')
        .order('created_at', { ascending: false })
        .limit(1000)
      if (queryError) setError(queryError.message)
      else setEntries((data as AuditEntry[]) ?? [])
      setLoading(false)
    }
    void load()
  }, [])

  const tables = useMemo(() => [...new Set(entries.map((entry) => entry.table_name))].sort(), [entries])
  const users = useMemo(() => {
    const uniqueUsers = new Map<string, Relationship<AuditUser>>()
    for (const entry of entries) {
      if (entry.user_id) uniqueUsers.set(entry.user_id, entry.users ?? null)
    }
    return [...uniqueUsers.entries()]
  }, [entries])
  const filteredEntries = useMemo(() => entries.filter((entry) => {
    const date = entry.created_at.slice(0, 10)
    return (!tableFilter || entry.table_name === tableFilter)
      && (!userFilter || entry.user_id === userFilter)
      && (!dateFrom || date >= dateFrom)
      && (!dateTo || date <= dateTo)
  }), [dateFrom, dateTo, entries, tableFilter, userFilter])

  const exportCsv = () => {
    const header = ['When', 'User', 'User ID', 'Action', 'Table', 'Record ID']
    const rows = filteredEntries.map((entry) => [
      entry.created_at,
      firstRelation(entry.users)?.full_name || firstRelation(entry.users)?.email || 'System',
      entry.user_id ?? '',
      entry.action,
      entry.table_name,
      entry.record_id ?? '',
    ])
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'audit-log.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  if (loading) return <div className="w-full p-8 text-gray-600"><Spinner className="mr-2 inline-block align-middle" /> Loading audit log…</div>
  if (role !== 'ADMIN') {
    return <div className="w-full px-4 py-5 sm:p-6"><Card className="p-8 text-center text-gray-700">The audit log is available to administrators only.</Card></div>
  }

  return (
    <div className="w-full px-4 py-5 sm:p-6">
      <PageHeader title={<LocalizedText>Audit Log</LocalizedText>} description="Sensitive changes to grades, fees, and user roles." actions={<Button type="button" onClick={exportCsv} disabled={filteredEntries.length === 0} className="bg-green-700 text-white hover:bg-green-800"><Download aria-hidden="true" />Export CSV</Button>} />
      {error && <Alert variant="destructive" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertDescription>{error}</AlertDescription></Alert>}
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Label className="text-sm font-medium text-gray-700">
          Table
          <Select value={tableFilter} onChange={(event) => setTableFilter(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2">
            <option value="">All tables</option>
            {tables.map((table) => <option key={table} value={table}>{table}</option>)}
          </Select>
        </Label>
        <Label className="text-sm font-medium text-gray-700">
          User
          <Select value={userFilter} onChange={(event) => setUserFilter(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2">
            <option value="">All users</option>
            {users.map(([id, profile]) => {
              const user = firstRelation(profile)
              return <option key={id} value={id}>{user?.full_name || user?.email || id}</option>
            })}
          </Select>
        </Label>
        <Label className="text-sm font-medium text-gray-700">
          From
          <Input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
        </Label>
        <Label className="text-sm font-medium text-gray-700">
          To
          <Input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} min={dateFrom || undefined} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
        </Label>
      </Card>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="w-full text-left text-sm">
            <TableHeader className="bg-gray-50 text-gray-600">
              <TableRow>
                <TableHead scope="col" className="px-4 py-3 font-semibold">When</TableHead>
                <TableHead scope="col" className="px-4 py-3 font-semibold">User</TableHead>
                <TableHead scope="col" className="px-4 py-3 font-semibold">Action</TableHead>
                <TableHead scope="col" className="px-4 py-3 font-semibold">Table</TableHead>
                <TableHead scope="col" className="px-4 py-3 font-semibold">Record</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredEntries.map((entry) => (
                <TableRow key={entry.id} className="border-t border-gray-100">
                  <TableCell className="px-4 py-3 text-xs text-gray-500">{new Date(entry.created_at).toLocaleString()}</TableCell>
                  <TableCell className="px-4 py-3">{firstRelation(entry.users)?.full_name || firstRelation(entry.users)?.email || 'System'}</TableCell>
                  <TableCell className="px-4 py-3 font-medium">{entry.action}</TableCell>
                  <TableCell className="px-4 py-3">{entry.table_name}</TableCell>
                  <TableCell className="px-4 py-3 text-xs text-gray-500">{entry.record_id}</TableCell>
                </TableRow>
              ))}
              {filteredEntries.length === 0 && <TableRow><TableCell colSpan={5} className="px-4 py-8 text-center text-gray-500">No audit entries match these filters.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
        <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-500">Showing at most the 1,000 most recent entries.</p>
      </Card>
    </div>
  )
}
