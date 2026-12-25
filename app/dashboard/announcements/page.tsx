'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, Megaphone, Users, Target } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { LocalizedText } from '@/components/providers/app-preferences'
import { firstRelation, type Relationship } from '@/lib/neon/relations'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Spinner } from '@/components/ui/spinner'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/ui/empty-state'

interface Announcement {
  id: string
  title: string
  body: string
  audience_role: string | null
  created_at: string
  users?: Relationship<{ full_name: string }>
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

function formatDateTime(value: string) {
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function AnnouncementsPage() {
  const [role, setRole] = useState('')
  const [userId, setUserId] = useState('')
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [form, setForm] = useState({ title: '', body: '', audience_role: '' })

  const canPost = ['ADMIN', 'STAFF', 'HOD', 'LECTURER'].includes(role)

  const load = useCallback(async () => {
    setError(null)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setError('Sign in to view announcements.'); setLoading(false); return }
    setUserId(user.id)
    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
    if (profile) setRole(profile.role)
    const { data: termData } = await supabase
      .from('academic_terms')
      .select('name, starts_on, ends_on')
      .eq('is_current', true)
      .maybeSingle()
    if (termData) setTerm(termData as AcademicTerm)
    const { data, error: queryError } = await supabase
      .from('announcements')
      .select('id, title, body, audience_role, created_at, users:created_by(full_name)')
      .order('created_at', { ascending: false })
    if (queryError) setError(queryError.message)
    else setAnnouncements((data as Announcement[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => { void load() }, [load])

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: insertError } = await supabase.from('announcements').insert({
      title: form.title.trim(),
      body: form.body.trim(),
      audience_role: form.audience_role || null,
      created_by: userId,
    })
    if (insertError) setError(insertError.message)
    else {
      setForm({ title: '', body: '', audience_role: '' })
      setMessage('Announcement posted.')
      await load()
    }
    setSaving(false)
  }

  const summary = useMemo(() => {
    const campusWide = announcements.filter((item) => !item.audience_role).length
    const roleTargeted = announcements.length - campusWide
    const postedThisTerm = term
      ? announcements.filter((item) => {
        const created = new Date(item.created_at).getTime()
        const start = new Date(`${term.starts_on}T00:00:00`).getTime()
        const end = new Date(`${term.ends_on}T23:59:59`).getTime()
        return created >= start && created <= end
      }).length
      : announcements.length
    return { total: announcements.length, campusWide, roleTargeted, postedThisTerm }
  }, [announcements, term])

  const statCards = [
    { label: 'Total announcements', value: summary.total, helper: 'Published on the notice board', icon: Megaphone },
    { label: 'Campus-wide', value: summary.campusWide, helper: 'Visible to every user', icon: Users },
    { label: 'Role-targeted', value: summary.roleTargeted, helper: 'Sent to a specific audience', icon: Target },
    { label: 'Posted this term', value: summary.postedThisTerm, helper: term ? `During ${term.name}` : 'Current academic term', icon: CalendarClock },
  ]

  if (loading) return <div className="w-full px-4 py-5 sm:p-8"><div className="flex items-center gap-2 py-10 text-sm text-slate-600 dark:text-slate-400"><Spinner /> Loading announcements…</div></div>

  return (
    <div className="w-full px-4 py-5 sm:p-6">
      <AcademicHeader
        title={<LocalizedText>Announcements</LocalizedText>}
        description={canPost
          ? 'Publish campus-wide or role-targeted notices, and review the announcement history.'
          : 'Campus-wide and role-targeted updates from faculty and administration.'}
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

      {error && <Alert variant="destructive" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40"><AlertDescription>{error}</AlertDescription></Alert>}
      {message && <Alert variant="success" className="mt-5 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/40"><AlertDescription>{message}</AlertDescription></Alert>}

      {canPost && (
        <Card className="mt-5 p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Megaphone className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Post announcement</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Choose an audience or leave it campus-wide.</p>
            </div>
          </div>
          <form onSubmit={create} className="mt-4 space-y-3">
            <div>
              <Label htmlFor="announcement-title" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Title</Label>
              <Input id="announcement-title" required maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Announcement title" className="w-full" />
            </div>
            <div>
              <Label htmlFor="announcement-body" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Message</Label>
              <Textarea id="announcement-body" required maxLength={2000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Message" rows={4} className="w-full" />
            </div>
            <div>
              <Label htmlFor="announcement-audience" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Audience</Label>
              <Select id="announcement-audience" value={form.audience_role} onChange={(e) => setForm({ ...form, audience_role: e.target.value })} className="w-full sm:max-w-xs">
                <option value="">All users</option>
                <option value="STUDENT">Students only</option>
                <option value="LECTURER">Lecturers only</option>
                <option value="STAFF">Staff only</option>
                <option value="HOD">HOD only</option>
                <option value="ADMIN">Admins only</option>
              </Select>
            </div>
            <Button disabled={saving} className="bg-emerald-800 text-white hover:bg-emerald-900">{saving ? 'Posting…' : 'Post announcement'}</Button>
          </form>
        </Card>
      )}

      <div className="mt-4 sm:mt-6 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Notice board</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{announcements.length} {announcements.length === 1 ? 'announcement' : 'announcements'} published</p>
        </div>
      </div>

      {announcements.length === 0 ? (
        <Card className="mt-4 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No announcements yet</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {canPost ? 'Post the first announcement using the form above.' : 'Updates from faculty and administration will appear here.'}
          </p>
        </Card>
      ) : (
        <div className="mt-4 space-y-4">
          {announcements.map((item) => (
            <Card key={item.id} className="p-5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <Megaphone className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{item.title}</h2>
                    <Badge variant={item.audience_role ? 'info' : 'secondary'} className="whitespace-nowrap">
                      {item.audience_role ?? 'All users'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                    {firstRelation(item.users)?.full_name || 'Staff'} · {formatDateTime(item.created_at)}
                  </p>
                  <p className="mt-3 whitespace-pre-wrap text-[13px] leading-6 text-slate-700 dark:text-slate-300">{item.body}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
