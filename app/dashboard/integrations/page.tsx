'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Clock, Network, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { LocalizedText } from '@/components/providers/app-preferences'

interface SyncStateRow {
  operation_name: string
  status: 'FRESH' | 'STALE' | 'REFRESHING' | 'FAILED'
  last_snapshot_id: string | null
  last_success_at: string | null
  last_attempt_at: string | null
  last_error: string | null
  record_count: number
}

interface ReceiptRow {
  import_id: string
  export_id: string
  approval_id: string
  learning_score_id: string
  student_external_id: string
  offering_external_id: string
  component_external_id: string
  submitted_maximum: string | number
  score: string | number
  score_revision: number
  approved_by_employee_id: string
  approved_at: string
  import_status: string
  received_at: string
}

interface AttemptRow {
  id: string
  correlation_id: string
  export_id: string | null
  http_status: number
  error_code: string | null
  outcome: 'ACCEPTED' | 'REPLAYED' | 'REJECTED'
  created_at: string
}

interface PolicyRow {
  policy_id: string
  label: string
  value_text: string
  is_demo_policy: boolean
}

function formatPhnomPenh(iso: string | null) {
  if (!iso) return 'Never'
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Asia/Phnom_Penh',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function IntegrationsPage() {
  const [syncStates, setSyncStates] = useState<SyncStateRow[]>([])
  const [receipts, setReceipts] = useState<ReceiptRow[]>([])
  const [attempts, setAttempts] = useState<AttemptRow[]>([])
  const [policies, setPolicies] = useState<PolicyRow[]>([])
  const [role, setRole] = useState('')
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadData = useCallback(async () => {
    setError('')
    const neon = createClient()
    const { data: { user } } = await neon.auth.getUser()
    if (user) {
      const { data: profile } = await neon.from('users').select('role').eq('id', user.id).single()
      if (profile?.role) setRole(profile.role)
    }

    const [syncRes, recRes, attRes, polRes] = await Promise.all([
      neon.from('hrms_sync_state').select('*').order('operation_name'),
      neon.from('assessment_import_receipts').select('*').order('received_at', { ascending: false }).limit(100),
      neon.from('assessment_import_attempts').select('*').order('created_at', { ascending: false }).limit(50),
      neon.from('ams_policies').select('policy_id, label, value_text, is_demo_policy').order('policy_id'),
    ])

    if (syncRes.error) setError(syncRes.error.message)
    else setSyncStates((syncRes.data as SyncStateRow[]) || [])

    if (recRes.data) setReceipts(recRes.data as ReceiptRow[])
    if (attRes.data) setAttempts(attRes.data as AttemptRow[])
    if (polRes.data) setPolicies(polRes.data as PolicyRow[])
    setLoading(false)
  }, [])

  const updatePolicy = async (policyId: string, valueText: string) => {
    if (role !== 'ADMIN') return
    setError('')
    const neon = createClient()
    const { error: updateError } = await neon
      .from('ams_policies')
      .update({ value_text: valueText, updated_at: new Date().toISOString() })
      .eq('policy_id', policyId)
    if (updateError) setError(updateError.message)
    else {
      setPolicies((prev) => prev.map((p) => (p.policy_id === policyId ? { ...p, value_text: valueText } : p)))
      setMessage(`Updated ${policyId} to "${valueText}".`)
    }
  }

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleSyncHrms = async () => {
    setSyncing(true)
    setError('')
    setMessage('')
    try {
      const res = await fetch('/api/v1/ams/integrations/sync-hrms', { method: 'POST' })
      const body = await res.json()
      if (!res.ok) {
        setError(body.error || 'HRMS sync failed.')
      } else {
        const failed = (body.results || []).filter((r: { status: string }) => r.status === 'FAILED').length
        setMessage(
          failed === 0
            ? 'All 4 HRMS projections synchronized cleanly.'
            : `HRMS sync completed with ${failed} failed operation(s). Check statuses below.`,
        )
        await loadData()
      }
    } catch {
      setError('Unable to reach HRMS sync endpoint.')
    }
    setSyncing(false)
  }

  const latestRevisionByTuple = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of receipts) {
      const key = `${r.student_external_id}|${r.offering_external_id}|${r.component_external_id}`
      const prev = map.get(key) ?? 0
      if (r.score_revision > prev) map.set(key, r.score_revision)
    }
    return map
  }, [receipts])

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner />
      </div>
    )
  }

  return (
    <div className="space-y-6 p-4 sm:p-6 lg:p-8">
      <AcademicHeader
        eyebrow="SCR-AMS-16 · DOC03 Contract 1.0.0"
        title={<LocalizedText>Integrations & Score Receipts</LocalizedText>}
        description="Monitor HRMS read-only projection freshness and inspect immutable INT07 assessment import receipts."
        actions={
          <Button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncHrms()}
            className="gap-2 bg-[#17634e] text-white hover:bg-[#124d3d]"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing HRMS…' : 'Sync HRMS Now'}
          </Button>
        }
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}

      {/* HRMS Projection Sync Status (IR-AMS-14..19) */}
      <div>
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          <Network className="h-4 w-4 text-[#17634e]" />
          HRMS Consumer Projections (15-min freshness · POL-AMS-09)
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {syncStates.map((s) => (
            <Card key={s.operation_name} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {s.operation_name}
                </span>
                <Badge
                  variant={s.status === 'FRESH' ? 'success' : s.status === 'FAILED' ? 'destructive' : 'warning'}
                  className="text-[10px]"
                >
                  {s.status}
                </Badge>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{s.record_count}</p>
              <p className="text-[11px] text-slate-500">Projected records</p>
              <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
                <Clock className="h-3 w-3" />
                {formatPhnomPenh(s.last_success_at)} (ICT)
              </p>
              {s.last_error && (
                <p className="mt-2 rounded-md bg-red-50 px-2 py-1 text-[11px] text-red-700 dark:bg-red-950/40 dark:text-red-300">
                  {s.last_error}
                </p>
              )}
            </Card>
          ))}
        </div>
      </div>

      {/* INT07 Read-Only Receipts (IR-AMS-13) */}
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-[#17634e]" />
              INT07 Assessment Import Receipts (Read-Only)
            </h2>
            <p className="mt-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
              Received and validated – not an official result. Immutable evidence for later AMS15 reconciliation.
            </p>
          </div>
          <Badge variant="secondary">{receipts.length} receipts</Badge>
        </div>

        {receipts.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="h-6 w-6" />}
            title="No INT07 receipts received yet"
            description="When LMS submits approved score evidence to POST /api/v1/ams/assessment-imports, immutable receipts will appear here."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Identifiers</TableHead>
                <TableHead>Tuple</TableHead>
                <TableHead>Score / Max</TableHead>
                <TableHead>Revision</TableHead>
                <TableHead>Approver & Time (ICT)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {receipts.map((r) => {
                const tupleKey = `${r.student_external_id}|${r.offering_external_id}|${r.component_external_id}`
                const isLatest = r.score_revision === latestRevisionByTuple.get(tupleKey)
                return (
                  <TableRow key={r.import_id}>
                    <TableCell className="font-mono text-[11px]">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{r.import_id}</p>
                      <p className="text-slate-500">exp: {r.export_id}</p>
                      <p className="text-slate-500">apr: {r.approval_id}</p>
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      <p>{r.student_external_id}</p>
                      <p>{r.offering_external_id}</p>
                      <p>{r.component_external_id}</p>
                    </TableCell>
                    <TableCell className="font-mono text-xs font-semibold">
                      {Number(r.score).toFixed(2)} / {Number(r.submitted_maximum).toFixed(2)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-bold">v{r.score_revision}</span>
                        {isLatest && <Badge variant="success" className="text-[10px]">Latest</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-[11px] text-slate-600 dark:text-slate-300">
                      <p className="font-mono">{r.approved_by_employee_id}</p>
                      <p>Approved: {formatPhnomPenh(r.approved_at)}</p>
                      <p>Received: {formatPhnomPenh(r.received_at)}</p>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* INT07 Attempt Log */}
      <Card className="p-5">
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          <ShieldAlert className="h-4 w-4 text-slate-500" />
          Recent INT07 Import Attempts
        </h2>
        {attempts.length === 0 ? (
          <p className="text-xs text-slate-500">No import attempts recorded yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time (ICT)</TableHead>
                <TableHead>Correlation ID</TableHead>
                <TableHead>Export ID</TableHead>
                <TableHead>Outcome</TableHead>
                <TableHead>Status / Code</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {attempts.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="text-xs">{formatPhnomPenh(a.created_at)}</TableCell>
                  <TableCell className="font-mono text-xs">{a.correlation_id}</TableCell>
                  <TableCell className="font-mono text-xs">{a.export_id || '—'}</TableCell>
                  <TableCell>
                    <Badge
                      variant={a.outcome === 'ACCEPTED' ? 'success' : a.outcome === 'REPLAYED' ? 'secondary' : 'destructive'}
                      className="text-[10px]"
                    >
                      {a.outcome}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {a.http_status}{a.error_code ? ` · ${a.error_code}` : ''}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {/* Configurable Demonstration Policies (XR-AMS-06) */}
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Configurable Policies (POL-AMS-05 to POL-AMS-18)
            </h2>
            <p className="text-xs text-slate-500">
              Demonstration policy values loaded from configuration without code edits (XR-AMS-06).
            </p>
          </div>
          <Badge variant="outline">{role === 'ADMIN' ? 'Admin Editable' : 'Read-Only'}</Badge>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {policies.map((p) => (
            <div key={p.policy_id} className="rounded-xl border border-[#e1e8e3] p-3 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold text-[#17634e] dark:text-emerald-400">{p.policy_id}</span>
                {p.is_demo_policy && <span className="text-[10px] font-medium text-amber-700 dark:text-amber-400">Demo policy</span>}
              </div>
              <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">{p.label}</p>
              {role === 'ADMIN' ? (
                <input
                  defaultValue={p.value_text}
                  onBlur={(e) => {
                    if (e.target.value !== p.value_text) {
                      void updatePolicy(p.policy_id, e.target.value)
                    }
                  }}
                  aria-label={p.label}
                  className="mt-2 h-8 w-full rounded-md border border-slate-200 bg-white px-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              ) : (
                <p className="mt-2 font-mono text-xs text-slate-600 dark:text-slate-300">{p.value_text}</p>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
