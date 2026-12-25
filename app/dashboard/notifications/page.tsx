'use client'

import { useEffect, useMemo, useState } from 'react'
import { Bell, BellRing, CheckCheck, CalendarDays } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Spinner } from '@/components/ui/spinner'

interface Notification {
  id: string
  title: string
  message: string
  is_read: boolean
  created_at: string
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

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [marking, setMarking] = useState(false)

  const loadNotifications = async () => {
    setError(null)
    const supabase = createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      setError(authError?.message || 'Sign in to view notifications.')
      setLoading(false)
      return
    }

    const { data: termData } = await supabase
      .from('academic_terms')
      .select('name, starts_on, ends_on')
      .eq('is_current', true)
      .maybeSingle()
    if (termData) setTerm(termData as AcademicTerm)

    const { data, error: queryError } = await supabase
      .from('notifications')
      .select('id, title, message, is_read, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (queryError) setError(queryError.message)
    else setNotifications((data as Notification[]) ?? [])
    setLoading(false)
  }

  useEffect(() => {
    void loadNotifications()
  }, [])

  const markAsRead = async (id: string) => {
    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
    if (!updateError) {
      setNotifications((current) => current.map((item) => item.id === id ? { ...item, is_read: true } : item))
      window.dispatchEvent(new Event('kit:notifications-changed'))
    }
  }

  const markAllAsRead = async () => {
    setMarking(true)
    const supabase = createClient()
    const unreadIds = notifications.filter((item) => !item.is_read).map((item) => item.id)
    if (unreadIds.length === 0) {
      setMarking(false)
      return
    }
    const { error: updateError } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .in('id', unreadIds)
    if (!updateError) {
      setNotifications((current) => current.map((item) => ({ ...item, is_read: true })))
      window.dispatchEvent(new Event('kit:notifications-changed'))
    }
    setMarking(false)
  }

  const summary = useMemo(() => {
    const unread = notifications.filter((item) => !item.is_read).length
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
    const lastSevenDays = notifications.filter((item) => new Date(item.created_at).getTime() >= weekAgo).length
    return { total: notifications.length, unread, read: notifications.length - unread, lastSevenDays }
  }, [notifications])

  const statCards = [
    { label: 'All notifications', value: summary.total, helper: 'Messages on your account', icon: Bell },
    { label: 'Unread', value: summary.unread, helper: 'Awaiting your attention', icon: BellRing },
    { label: 'Read', value: summary.read, helper: 'Already reviewed', icon: CheckCheck },
    { label: 'Last 7 days', value: summary.lastSevenDays, helper: 'Recent account activity', icon: CalendarDays },
  ]

  if (loading) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <div className="space-y-4">
          {[1, 2, 3].map((item) => (
            <div key={item} className="h-20 rounded-lg bg-gray-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>Notifications</LocalizedText>}
        description="Stay updated on leave decisions and account activity."
        actions={(
          <Button
            onClick={() => void markAllAsRead()}
            disabled={marking || summary.unread === 0}
            className="bg-emerald-800 text-white hover:bg-emerald-900"
          >
            <CheckCheck className="mr-2 h-4 w-4" />
            {marking ? 'Marking…' : 'Mark all read'}
          </Button>
        )}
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

      {error && (
        <Alert variant="destructive" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40"><AlertDescription>{error}</AlertDescription></Alert>
      )}

      <div className="mt-4 sm:mt-6 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Inbox</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.unread} unread of {summary.total} {summary.total === 1 ? 'notification' : 'notifications'}
          </p>
        </div>
      </div>

      {notifications.length === 0 ? (
        <Card className="mt-4 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No notifications yet</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Leave decisions and account activity will appear here.</p>
        </Card>
      ) : (
        <div className="mt-4 space-y-3">
          {notifications.map((notification) => (
            <Card
              key={notification.id}
              className={`p-4 sm:p-5 ${notification.is_read ? '' : 'border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30'}`}
            >
              <div className="flex items-start gap-3">
                <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${notification.is_read ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'}`}>
                  {notification.is_read ? <Bell className="h-[18px] w-[18px]" /> : <BellRing className="h-[18px] w-[18px]" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{notification.title}</p>
                    {!notification.is_read && <Badge variant="info" className="whitespace-nowrap">Unread</Badge>}
                  </div>
                  <p className="mt-1 text-[13px] leading-6 text-slate-700 dark:text-slate-300">{notification.message}</p>
                  <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">{formatDateTime(notification.created_at)}</p>
                </div>
                {!notification.is_read && (
                  <Button
                    onClick={() => void markAsRead(notification.id)}
                    variant="outline"
                    className="shrink-0 text-xs"
                  >
                    Mark read
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
