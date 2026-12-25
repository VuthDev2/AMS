'use client'

import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { Save } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Label } from '@/components/ui/label'

export default function SettingsPage() {
  const [threshold, setThreshold] = useState(75)
  const [sessionTimeout, setSessionTimeout] = useState(30)
  const [lockWindow, setLockWindow] = useState(24)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const loadSettings = async () => {
      const supabase = createClient()
      const { data, error: queryError } = await supabase.from('app_settings').select('key, value')
      if (queryError) {
        setError(queryError.message)
        setLoading(false)
        return
      }
      const map = new Map((data ?? []).map((row: any) => [row.key, row.value]))
      setThreshold(Number(map.get('attendance_threshold') ?? 75))
      setSessionTimeout(Number(map.get('session_timeout_minutes') ?? 30))
      setLockWindow(Number(map.get('attendance_edit_lock_hours') ?? 24))
      setLoading(false)
    }
    void loadSettings()
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const updates = [
      { key: 'attendance_threshold', value: String(threshold) },
      { key: 'session_timeout_minutes', value: String(sessionTimeout) },
      { key: 'attendance_edit_lock_hours', value: String(lockWindow) },
    ]
    for (const update of updates) {
      const { error: upsertError } = await supabase
        .from('app_settings')
        .upsert({ key: update.key, value: update.value, updated_by: user?.id ?? null, updated_at: new Date().toISOString() })
      if (upsertError) {
        setError(upsertError.message)
        setSaving(false)
        return
      }
    }
    setMessage('Settings saved.')
    setSaving(false)
  }

  if (loading) return <div className="w-full p-8 text-gray-600"><Spinner className="mr-2 inline-block align-middle" /> Loading settings…</div>

  return (
    <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
      <PageHeader title={<LocalizedText>System Settings</LocalizedText>} description="Configure attendance thresholds, sessions, and audit defaults." />

      {error && <Alert variant="destructive" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertDescription>{error}</AlertDescription></Alert>}
      {message && <Alert variant="success" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800"><AlertDescription>{message}</AlertDescription></Alert>}

      <Card className="p-4 sm:p-6 border border-gray-200 rounded-lg">
        <div className="space-y-6">
          <Label className="block text-sm font-medium text-gray-700">
            Default attendance threshold (%)
            <Input value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-2" type="number" min={0} max={100} />
          </Label>
          <Label className="block text-sm font-medium text-gray-700">
            Session timeout in minutes
            <Input value={sessionTimeout} onChange={(e) => setSessionTimeout(Number(e.target.value))} className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-2" type="number" min={5} />
          </Label>
          <Label className="block text-sm font-medium text-gray-700">
            Attendance edit lock window (hours)
            <Select value={lockWindow} onChange={(e) => setLockWindow(Number(e.target.value))} className="mt-2 w-full rounded-lg border border-gray-300 px-4 py-2">
              <option value={12}>12 hours</option>
              <option value={24}>24 hours</option>
              <option value={48}>48 hours</option>
            </Select>
          </Label>
          <Button type="button" disabled={saving} onClick={() => void handleSave()} className="bg-green-700 hover:bg-green-700 text-white">
            <Save className="h-4 w-4 mr-2" />
            {saving ? 'Saving…' : 'Save Settings'}
          </Button>
        </div>
      </Card>
    </div>
  )
}
