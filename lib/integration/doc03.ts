import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { neon } from '@neondatabase/serverless'

export const CONTRACT_VERSION = '1.0.0'
export const PROVIDER_AUDIENCE = 'kit-capstone-ams-api'
const CORRELATION_ID_RE = /^[A-Za-z0-9._:-]{1,64}$/
const SNAPSHOT_TTL_MS = 10 * 60 * 1000 // 10 minutes
const RECOGNITION_TTL_MS = 70 * 60 * 1000 // 70 minutes

export function getSql() {
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error('DATABASE_URL is required for server-side integration queries.')
  }
  return neon(url)
}

export function hashToken(rawToken: string) {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex')
}

export function generateSafeId(prefix: string) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`
}

export interface ServicePrincipal {
  id: string
  principal_name: string
  consumer_category: string
  audience: string
  scopes: string[]
  is_revoked: boolean
  expires_at: string | null
}

function baseHeaders(correlationId: string) {
  return {
    'X-Correlation-ID': correlationId,
    'X-KIT-Contract-Version': CONTRACT_VERSION,
    'Cache-Control': 'no-store',
  }
}

export function problemResponse(
  status: number,
  code: string,
  detail: string,
  correlationId: string,
) {
  return NextResponse.json(
    {
      type: `urn:kit:ams:problem:${code.toLowerCase()}`,
      title: code,
      status,
      code,
      detail,
      correlationId,
    },
    { status, headers: baseHeaders(correlationId) },
  )
}

export function okResponse(body: unknown, correlationId: string, status = 200) {
  return NextResponse.json(body, { status, headers: baseHeaders(correlationId) })
}

export function parseCorrelationId(req: NextRequest): { valid: boolean; correlationId: string } {
  const raw = req.headers.get('x-correlation-id')
  if (raw === null || raw === '') {
    return { valid: true, correlationId: generateSafeId('cor') }
  }
  if (!CORRELATION_ID_RE.test(raw)) {
    return { valid: false, correlationId: generateSafeId('cor') }
  }
  return { valid: true, correlationId: raw }
}

/**
 * Authenticates an incoming LMS service-principal request following IR-AMS-01 precedence:
 * 1) Authentication (401 INVALID_CREDENTIAL)
 * 2) Consumer category & scope (403 FORBIDDEN)
 * 3) Contract version header (400 MISSING_CONTRACT_VERSION / 409 CONTRACT_VERSION_UNSUPPORTED)
 * 4) Correlation ID validity (400 MALFORMED_REQUEST)
 */
export async function authenticateProviderRequest(
  req: NextRequest,
  requiredScope: string,
): Promise<
  | { ok: true; principal: ServicePrincipal; correlationId: string }
  | { ok: false; response: NextResponse }
> {
  const { valid: validCorr, correlationId } = parseCorrelationId(req)

  const authHeader = req.headers.get('authorization') || ''
  if (!authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      response: problemResponse(401, 'INVALID_CREDENTIAL', 'Missing or malformed Bearer token.', correlationId),
    }
  }
  const token = authHeader.slice('Bearer '.length).trim()
  if (!token) {
    return {
      ok: false,
      response: problemResponse(401, 'INVALID_CREDENTIAL', 'Empty Bearer token.', correlationId),
    }
  }

  let principal: ServicePrincipal | undefined
  try {
    const sql = getSql()
    const tokenHash = hashToken(token)
    const rows = (await sql`
      select id, principal_name, consumer_category, audience, scopes, is_revoked, expires_at
      from public.service_principals
      where token_hash = ${tokenHash}
      limit 1
    `) as ServicePrincipal[]
    principal = rows[0]
  } catch {
    return {
      ok: false,
      response: problemResponse(503, 'DEPENDENCY_UNAVAILABLE', 'Authentication store is temporarily unavailable.', correlationId),
    }
  }

  if (!principal) {
    return {
      ok: false,
      response: problemResponse(401, 'INVALID_CREDENTIAL', 'Credential is not recognized.', correlationId),
    }
  }
  if (principal.is_revoked) {
    return {
      ok: false,
      response: problemResponse(401, 'INVALID_CREDENTIAL', 'Credential has been revoked.', correlationId),
    }
  }
  if (principal.expires_at && new Date(principal.expires_at).getTime() <= Date.now()) {
    return {
      ok: false,
      response: problemResponse(401, 'INVALID_CREDENTIAL', 'Credential has expired.', correlationId),
    }
  }
  if (principal.audience !== PROVIDER_AUDIENCE) {
    return {
      ok: false,
      response: problemResponse(401, 'INVALID_CREDENTIAL', 'Credential audience does not match AMS API.', correlationId),
    }
  }

  if (principal.consumer_category !== 'LMS') {
    return {
      ok: false,
      response: problemResponse(403, 'FORBIDDEN', 'Consumer category is not permitted on this endpoint.', correlationId),
    }
  }
  if (!principal.scopes.includes(requiredScope)) {
    return {
      ok: false,
      response: problemResponse(403, 'FORBIDDEN', `Missing required scope: ${requiredScope}.`, correlationId),
    }
  }

  const version = req.headers.get('x-kit-contract-version')
  if (!version) {
    return {
      ok: false,
      response: problemResponse(400, 'MISSING_CONTRACT_VERSION', 'X-KIT-Contract-Version header is required.', correlationId),
    }
  }
  if (version !== CONTRACT_VERSION) {
    return {
      ok: false,
      response: problemResponse(409, 'CONTRACT_VERSION_UNSUPPORTED', `Unsupported contract version: ${version}. Expected ${CONTRACT_VERSION}.`, correlationId),
    }
  }

  if (!validCorr) {
    return {
      ok: false,
      response: problemResponse(400, 'MALFORMED_REQUEST', 'X-Correlation-ID contains invalid characters or length.', correlationId),
    }
  }

  return { ok: true, principal, correlationId }
}

function encodeCursor(snapshotId: string, offset: number, pageSize: number): string {
  return Buffer.from(JSON.stringify({ s: snapshotId, o: offset, p: pageSize }), 'utf8').toString('base64url')
}

function decodeCursor(cursor: string): { s: string; o: number; p: number } | null {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    if (
      typeof parsed?.s !== 'string' ||
      typeof parsed?.o !== 'number' ||
      !Number.isInteger(parsed.o) ||
      parsed.o < 0 ||
      typeof parsed?.p !== 'number' ||
      !Number.isInteger(parsed.p)
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export async function serveSnapshotCollection<T>(
  req: NextRequest,
  options: {
    operationId: string
    requiredScope: string
    loadAllItems: () => Promise<T[]>
  },
): Promise<NextResponse> {
  const auth = await authenticateProviderRequest(req, options.requiredScope)
  if (!auth.ok) return auth.response
  const { principal, correlationId } = auth

  // Only pageSize and cursor are allowed query parameters (IR-AMS-02).
  const allowed = new Set(['pageSize', 'cursor'])
  for (const key of req.nextUrl.searchParams.keys()) {
    if (!allowed.has(key)) {
      return problemResponse(400, 'INVALID_QUERY', `Undeclared query parameter: ${key}.`, correlationId)
    }
  }

  const pageSizeRaw = req.nextUrl.searchParams.get('pageSize')
  let pageSize = 50
  if (pageSizeRaw !== null) {
    if (!/^\d+$/.test(pageSizeRaw)) {
      return problemResponse(400, 'INVALID_QUERY', 'pageSize must be an integer between 1 and 100.', correlationId)
    }
    pageSize = Number(pageSizeRaw)
    if (pageSize < 1 || pageSize > 100) {
      return problemResponse(400, 'INVALID_QUERY', 'pageSize must be between 1 and 100.', correlationId)
    }
  }

  const cursorRaw = req.nextUrl.searchParams.get('cursor')
  const sql = getSql()

  if (!cursorRaw) {
    try {
      const items = await options.loadAllItems()
      const snapshotId = generateSafeId('snp')
      const now = Date.now()
      const snapshotAt = new Date(now).toISOString()
      const expiresAt = new Date(now + SNAPSHOT_TTL_MS).toISOString()
      const recognitionUntil = new Date(now + RECOGNITION_TTL_MS).toISOString()

      await sql`
        insert into public.api_snapshots (snapshot_id, caller_principal_id, operation_id, page_size, snapshot_at, expires_at, recognition_until, items)
        values (${snapshotId}, ${principal.id}, ${options.operationId}, ${pageSize}, ${snapshotAt}, ${expiresAt}, ${recognitionUntil}, ${JSON.stringify(items)}::jsonb)
      `

      const pageItems = items.slice(0, pageSize)
      const nextCursor = items.length > pageSize ? encodeCursor(snapshotId, pageSize, pageSize) : null

      return okResponse({ snapshotId, snapshotAt, nextCursor, items: pageItems }, correlationId)
    } catch {
      return problemResponse(500, 'INTERNAL_ERROR', 'Unable to create snapshot for requested collection.', correlationId)
    }
  }

  const decoded = decodeCursor(cursorRaw)
  if (!decoded) {
    return problemResponse(400, 'INVALID_CURSOR', 'Cursor is malformed or invalid.', correlationId)
  }

  if (pageSizeRaw !== null && pageSize !== decoded.p) {
    return problemResponse(400, 'INVALID_QUERY', 'pageSize must match the cursor snapshot pageSize.', correlationId)
  }

  const rows = (await sql`
    select snapshot_id, caller_principal_id, operation_id, page_size, snapshot_at, expires_at, recognition_until, items
    from public.api_snapshots
    where snapshot_id = ${decoded.s}
    limit 1
  `) as Array<{
    snapshot_id: string
    caller_principal_id: string
    operation_id: string
    page_size: number
    snapshot_at: string
    expires_at: string
    recognition_until: string
    items: T[]
  }>

  const snapshot = rows[0]
  if (!snapshot || snapshot.caller_principal_id !== principal.id || snapshot.operation_id !== options.operationId) {
    return problemResponse(400, 'INVALID_CURSOR', 'Cursor does not belong to this caller or operation.', correlationId)
  }

  const now = Date.now()
  const expMs = new Date(snapshot.expires_at).getTime()
  const recMs = new Date(snapshot.recognition_until).getTime()
  if (now >= recMs) {
    return problemResponse(400, 'INVALID_CURSOR', 'Cursor is no longer recognized.', correlationId)
  }
  if (now >= expMs) {
    return problemResponse(409, 'SNAPSHOT_EXPIRED', 'Snapshot has expired; restart paging without a cursor.', correlationId)
  }

  const allItems = Array.isArray(snapshot.items) ? snapshot.items : []
  const pageItems = allItems.slice(decoded.o, decoded.o + snapshot.page_size)
  const nextOffset = decoded.o + snapshot.page_size
  const nextCursor = nextOffset < allItems.length ? encodeCursor(snapshot.snapshot_id, nextOffset, snapshot.page_size) : null

  return okResponse(
    {
      snapshotId: snapshot.snapshot_id,
      snapshotAt: new Date(snapshot.snapshot_at).toISOString(),
      nextCursor,
      items: pageItems,
    },
    correlationId,
  )
}

export function asciiCompare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}
