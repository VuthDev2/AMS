import { CONTRACT_VERSION, generateSafeId, getSql } from '@/lib/integration/doc03'

const MAX_ATTEMPTS = 3
const BACKOFF_MS = [1000, 2000]
const REQUEST_TIMEOUT_MS = 10_000

const UNIT_FIELDS = new Set(['orgUnitId', 'name', 'parentUnitId', 'status', 'revision', 'updatedAt'])
const EMPLOYEE_FIELDS = new Set(['employeeId', 'fullName', 'email', 'unitId', 'positionTitle', 'employmentStatus', 'revision', 'updatedAt'])
const STATUS_FIELDS = new Set(['employeeId', 'status', 'effectiveDate', 'revision', 'updatedAt'])
const AVAILABILITY_FIELDS = new Set(['availabilityId', 'employeeId', 'startAt', 'endAt', 'status', 'revision', 'updatedAt'])

export interface SyncResult {
  operation: string
  status: 'FRESH' | 'FAILED'
  recordCount: number
  snapshotId?: string
  error?: string
}

function getHrmsConfig() {
  const origin = process.env.HRMS_API_ORIGIN?.replace(/\/+$/, '')
  const token = process.env.HRMS_SERVICE_TOKEN
  const contractVersion = process.env.HRMS_CONTRACT_VERSION || CONTRACT_VERSION

  if (!origin || !token) {
    throw new Error('HRMS_API_ORIGIN and HRMS_SERVICE_TOKEN must be configured on the server.')
  }
  if (/placeholder|changeme|example/i.test(token)) {
    throw new Error('Refusing placeholder HRMS_SERVICE_TOKEN credential.')
  }
  return { origin, token, contractVersion }
}

function assertOnlyAllowedFields(item: Record<string, unknown>, allowed: Set<string>, opName: string) {
  for (const key of Object.keys(item)) {
    if (!allowed.has(key)) {
      throw new Error(`${opName}: contract violation — undeclared field "${key}" rejected.`)
    }
  }
}

async function fetchWithRetry(url: string, token: string, expectedVersion: string): Promise<{ body: Record<string, unknown>; version: string | null }> {
  let lastError: Error | null = null

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-KIT-Contract-Version': expectedVersion,
          'X-Correlation-ID': generateSafeId('cor'),
          Accept: 'application/json',
        },
        signal: controller.signal,
        cache: 'no-store',
      })
      clearTimeout(timer)

      if (res.ok) {
        const version = res.headers.get('x-kit-contract-version')
        if (version && version !== expectedVersion) {
          throw new Error(`Incompatible HRMS contract version: ${version}. Expected ${expectedVersion}.`)
        }
        const body = (await res.json()) as Record<string, unknown>
        return { body, version }
      }

      // Only retry 429 and 503 (IR-AMS-19).
      if ((res.status === 429 || res.status === 503) && attempt < MAX_ATTEMPTS) {
        const retryAfterSec = Number(res.headers.get('retry-after'))
        const waitMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec * 1000 : BACKOFF_MS[attempt - 1]
        await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 5000)))
        continue
      }

      throw new Error(`HRMS returned HTTP ${res.status}.`)
    } catch (err) {
      clearTimeout(timer)
      lastError = err instanceof Error ? err : new Error('Network error calling HRMS.')
      const isNonRetryable = /HTTP (400|401|403|404|409|422)|Incompatible HRMS/.test(lastError.message)
      if (isNonRetryable || attempt >= MAX_ATTEMPTS) break
      await new Promise((resolve) => setTimeout(resolve, BACKOFF_MS[attempt - 1]))
    }
  }

  throw lastError ?? new Error('HRMS request failed.')
}

async function fetchFullSnapshot(
  path: string,
  operationName: string,
): Promise<{ snapshotId: string; items: Array<Record<string, unknown>> }> {
  const { origin, token, contractVersion } = getHrmsConfig()
  const staged: Array<Record<string, unknown>> = []
  let snapshotId: string | null = null
  let snapshotAt: string | null = null
  let cursor: string | null = null

  for (let page = 0; page < 50; page += 1) {
    const url = new URL(`${origin}${path}`)
    url.searchParams.set('pageSize', '100')
    if (cursor) url.searchParams.set('cursor', cursor)

    const { body } = await fetchWithRetry(url.toString(), token, contractVersion)
    const pageSnapshotId = String(body.snapshotId || '')
    const pageSnapshotAt = String(body.snapshotAt || '')
    const items = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : null
    const nextCursor = body.nextCursor === null || body.nextCursor === undefined ? null : String(body.nextCursor)

    if (!pageSnapshotId || !items) {
      throw new Error(`${operationName}: malformed snapshot page.`)
    }
    if (snapshotId === null) {
      snapshotId = pageSnapshotId
      snapshotAt = pageSnapshotAt
    } else if (pageSnapshotId !== snapshotId || pageSnapshotAt !== snapshotAt) {
      throw new Error(`${operationName}: inconsistent snapshot metadata across pages.`)
    }

    staged.push(...items)
    if (!nextCursor) break
    cursor = nextCursor
  }

  return { snapshotId: snapshotId ?? '', items: staged }
}

function validateNoCycles(units: Array<{ orgUnitId: string; parentUnitId: string | null }>) {
  const parentMap = new Map(units.map((u) => [u.orgUnitId, u.parentUnitId]))
  for (const unit of units) {
    const seen = new Set<string>()
    let current: string | null | undefined = unit.orgUnitId
    while (current) {
      if (seen.has(current)) {
        throw new Error(`listOrgUnits: cycle detected involving unit "${current}".`)
      }
      seen.add(current)
      const parent = parentMap.get(current)
      if (parent && !parentMap.has(parent)) {
        throw new Error(`listOrgUnits: unresolved parent unit "${parent}".`)
      }
      current = parent
    }
  }
}

async function markSyncFailure(operationName: string, message: string) {
  const sql = getSql()
  await sql`
    update public.hrms_sync_state
    set status = 'FAILED', last_attempt_at = now(), last_error = ${message.slice(0, 300)}, updated_at = now()
    where operation_name = ${operationName}
  `
}

async function markSyncSuccess(operationName: string, snapshotId: string, count: number) {
  const sql = getSql()
  await sql`
    update public.hrms_sync_state
    set status = 'FRESH', last_snapshot_id = ${snapshotId}, last_success_at = now(), last_attempt_at = now(), last_error = null, record_count = ${count}, updated_at = now()
    where operation_name = ${operationName}
  `
}

export async function syncAllHrmsProjections(): Promise<SyncResult[]> {
  const results: SyncResult[] = []
  const sql = getSql()

  // 1. Units (IR-AMS-14)
  try {
    const { snapshotId, items } = await fetchFullSnapshot('/api/v1/hrms/directory/units', 'listOrgUnits')
    for (const item of items) assertOnlyAllowedFields(item, UNIT_FIELDS, 'listOrgUnits')
    const parsed = items.map((i) => ({
      orgUnitId: String(i.orgUnitId),
      name: String(i.name),
      parentUnitId: i.parentUnitId ? String(i.parentUnitId) : null,
      status: String(i.status || 'ACTIVE'),
      revision: Number(i.revision || 1),
    }))
    validateNoCycles(parsed)

    const seenIds = parsed.map((u) => u.orgUnitId)
    for (const u of parsed) {
      await sql`
        insert into public.hrms_units (org_unit_id, name, parent_unit_id, status, revision, reference_available, updated_at)
        values (${u.orgUnitId}, ${u.name}, ${u.parentUnitId}, ${u.status}, ${u.revision}, true, now())
        on conflict (org_unit_id) do update
          set name = excluded.name, parent_unit_id = excluded.parent_unit_id, status = excluded.status,
              revision = excluded.revision, reference_available = true, updated_at = now()
          where excluded.revision >= public.hrms_units.revision
      `
    }
    if (seenIds.length > 0) {
      await sql`update public.hrms_units set reference_available = false where not (org_unit_id = any(${seenIds}))`
    }
    await markSyncSuccess('listOrgUnits', snapshotId, parsed.length)
    results.push({ operation: 'listOrgUnits', status: 'FRESH', recordCount: parsed.length, snapshotId })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unit sync failed.'
    await markSyncFailure('listOrgUnits', msg)
    results.push({ operation: 'listOrgUnits', status: 'FAILED', recordCount: 0, error: msg })
  }

  // 2. Employee directory (IR-AMS-15)
  try {
    const { snapshotId, items } = await fetchFullSnapshot('/api/v1/hrms/directory/employees', 'listEmployeeDirectory')
    for (const item of items) assertOnlyAllowedFields(item, EMPLOYEE_FIELDS, 'listEmployeeDirectory')
    const seenIds = items.map((e) => String(e.employeeId))
    for (const e of items) {
      await sql`
        insert into public.hrms_employees (employee_id, full_name, email, unit_id, position_title, employment_status, revision, reference_available, updated_at)
        values (
          ${String(e.employeeId)},
          ${String(e.fullName)},
          ${e.email ? String(e.email) : null},
          ${e.unitId ? String(e.unitId) : null},
          ${e.positionTitle ? String(e.positionTitle) : null},
          ${String(e.employmentStatus || 'ACTIVE')},
          ${Number(e.revision || 1)},
          true,
          now()
        )
        on conflict (employee_id) do update
          set full_name = excluded.full_name, email = excluded.email, unit_id = excluded.unit_id,
              position_title = excluded.position_title, employment_status = excluded.employment_status,
              revision = excluded.revision, reference_available = true, updated_at = now()
          where excluded.revision >= public.hrms_employees.revision
      `
    }
    if (seenIds.length > 0) {
      await sql`update public.hrms_employees set reference_available = false where not (employee_id = any(${seenIds}))`
    }
    await markSyncSuccess('listEmployeeDirectory', snapshotId, items.length)
    results.push({ operation: 'listEmployeeDirectory', status: 'FRESH', recordCount: items.length, snapshotId })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Employee directory sync failed.'
    await markSyncFailure('listEmployeeDirectory', msg)
    results.push({ operation: 'listEmployeeDirectory', status: 'FAILED', recordCount: 0, error: msg })
  }

  // 3. Employee statuses (IR-AMS-16)
  try {
    const { snapshotId, items } = await fetchFullSnapshot('/api/v1/hrms/employee-statuses', 'listEmployeeStatuses')
    for (const item of items) assertOnlyAllowedFields(item, STATUS_FIELDS, 'listEmployeeStatuses')
    const seenIds = items.map((s) => String(s.employeeId))
    for (const s of items) {
      await sql`
        insert into public.hrms_employee_statuses (employee_id, status, effective_date, revision, reference_available, verified_at, updated_at)
        values (
          ${String(s.employeeId)},
          ${String(s.status)},
          ${s.effectiveDate ? String(s.effectiveDate) : null},
          ${Number(s.revision || 1)},
          true,
          now(),
          now()
        )
        on conflict (employee_id) do update
          set status = excluded.status, effective_date = excluded.effective_date,
              revision = excluded.revision, reference_available = true, verified_at = now(), updated_at = now()
          where excluded.revision >= public.hrms_employee_statuses.revision
      `
    }
    if (seenIds.length > 0) {
      await sql`update public.hrms_employee_statuses set reference_available = false where not (employee_id = any(${seenIds}))`
    }
    await markSyncSuccess('listEmployeeStatuses', snapshotId, items.length)
    results.push({ operation: 'listEmployeeStatuses', status: 'FRESH', recordCount: items.length, snapshotId })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Employee status sync failed.'
    await markSyncFailure('listEmployeeStatuses', msg)
    results.push({ operation: 'listEmployeeStatuses', status: 'FAILED', recordCount: 0, error: msg })
  }

  // 4. Availability windows (IR-AMS-17)
  try {
    const { snapshotId, items } = await fetchFullSnapshot('/api/v1/hrms/availability', 'listAvailability')
    for (const item of items) assertOnlyAllowedFields(item, AVAILABILITY_FIELDS, 'listAvailability')
    const seenIds = items.map((a) => String(a.availabilityId))
    for (const a of items) {
      await sql`
        insert into public.hrms_availability (availability_id, employee_id, start_at, end_at, status, revision, reference_available, updated_at)
        values (
          ${String(a.availabilityId)},
          ${String(a.employeeId)},
          ${String(a.startAt)},
          ${String(a.endAt)},
          ${String(a.status)},
          ${Number(a.revision || 1)},
          true,
          now()
        )
        on conflict (availability_id) do update
          set employee_id = excluded.employee_id, start_at = excluded.start_at, end_at = excluded.end_at,
              status = excluded.status, revision = excluded.revision, reference_available = true, updated_at = now()
          where excluded.revision >= public.hrms_availability.revision
      `
    }
    if (seenIds.length > 0) {
      await sql`update public.hrms_availability set reference_available = false where not (availability_id = any(${seenIds}))`
    }
    await markSyncSuccess('listAvailability', snapshotId, items.length)
    results.push({ operation: 'listAvailability', status: 'FRESH', recordCount: items.length, snapshotId })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Availability sync failed.'
    await markSyncFailure('listAvailability', msg)
    results.push({ operation: 'listAvailability', status: 'FAILED', recordCount: 0, error: msg })
  }

  return results
}
