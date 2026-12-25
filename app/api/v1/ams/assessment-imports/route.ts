import { NextRequest } from 'next/server'
import {
  authenticateProviderRequest,
  generateSafeId,
  getSql,
  okResponse,
  problemResponse,
} from '@/lib/integration/doc03'

const MAX_BODY_BYTES = 64 * 1024 // 64 KiB
const DECIMAL_2_RE = /^(?:0|[1-9]\d*)\.\d{2}$/
const ID_RE = /^[a-z]{3}_[A-Za-z0-9_-]{4,60}$/
const ALLOWED_FIELDS = new Set([
  'exportId',
  'approvalId',
  'learningScoreId',
  'studentId',
  'offeringId',
  'componentId',
  'maximumScore',
  'score',
  'scoreRevision',
  'approvedByEmployeeId',
  'approvedAt',
])

interface AssessmentImportPayload {
  exportId: string
  approvalId: string
  learningScoreId: string
  studentId: string
  offeringId: string
  componentId: string
  maximumScore: string
  score: string
  scoreRevision: number
  approvedByEmployeeId: string
  approvedAt: string
}

function toCents(decimalStr: string): number {
  const [whole, frac] = decimalStr.split('.')
  return Number(whole) * 100 + Number(frac)
}

function canonicalize(payload: AssessmentImportPayload): string {
  return JSON.stringify({
    exportId: payload.exportId,
    approvalId: payload.approvalId,
    learningScoreId: payload.learningScoreId,
    studentId: payload.studentId,
    offeringId: payload.offeringId,
    componentId: payload.componentId,
    maximumScore: payload.maximumScore,
    score: payload.score,
    scoreRevision: payload.scoreRevision,
    approvedByEmployeeId: payload.approvedByEmployeeId,
    approvedAt: new Date(payload.approvedAt).toISOString(),
  })
}

async function logAttempt(
  correlationId: string,
  exportId: string | null,
  principalId: string,
  httpStatus: number,
  errorCode: string | null,
  outcome: 'ACCEPTED' | 'REPLAYED' | 'REJECTED',
) {
  try {
    const sql = getSql()
    await sql`
      insert into public.assessment_import_attempts (correlation_id, export_id, caller_principal_id, http_status, error_code, outcome)
      values (${correlationId}, ${exportId}, ${principalId}, ${httpStatus}, ${errorCode}, ${outcome})
    `
  } catch {
    // Do not mask the primary response if attempt logging fails.
  }
}

export async function POST(req: NextRequest) {
  const auth = await authenticateProviderRequest(req, 'ams.assessment_imports.write')
  if (!auth.ok) return auth.response
  const { principal, correlationId } = auth

  const contentType = req.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('application/json')) {
    await logAttempt(correlationId, null, principal.id, 415, 'UNSUPPORTED_MEDIA_TYPE', 'REJECTED')
    return problemResponse(415, 'UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json.', correlationId)
  }

  let rawBody = ''
  try {
    rawBody = await req.text()
  } catch {
    await logAttempt(correlationId, null, principal.id, 400, 'MALFORMED_REQUEST', 'REJECTED')
    return problemResponse(400, 'MALFORMED_REQUEST', 'Unable to read request body.', correlationId)
  }

  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    await logAttempt(correlationId, null, principal.id, 413, 'PAYLOAD_TOO_LARGE', 'REJECTED')
    return problemResponse(413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds 64 KiB limit.', correlationId)
  }

  let parsed: Record<string, unknown>
  try {
    const value = JSON.parse(rawBody)
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('Root must be JSON object')
    }
    parsed = value as Record<string, unknown>
  } catch {
    await logAttempt(correlationId, null, principal.id, 400, 'MALFORMED_REQUEST', 'REJECTED')
    return problemResponse(400, 'MALFORMED_REQUEST', 'Request body must be valid JSON object.', correlationId)
  }

  const exportId = typeof parsed.exportId === 'string' ? parsed.exportId : null
  const idempotencyKey = req.headers.get('idempotency-key')
  if (!idempotencyKey || !exportId || idempotencyKey !== exportId) {
    await logAttempt(correlationId, exportId, principal.id, 400, 'MALFORMED_REQUEST', 'REJECTED')
    return problemResponse(400, 'MALFORMED_REQUEST', 'Idempotency-Key header is required and must equal exportId.', correlationId)
  }

  // Strict schema check: reject missing or undeclared fields.
  for (const key of Object.keys(parsed)) {
    if (!ALLOWED_FIELDS.has(key)) {
      await logAttempt(correlationId, exportId, principal.id, 400, 'INVALID_SCHEMA', 'REJECTED')
      return problemResponse(400, 'INVALID_SCHEMA', `Undeclared field: ${key}.`, correlationId)
    }
  }
  for (const key of ALLOWED_FIELDS) {
    if (!(key in parsed) || parsed[key] === null || parsed[key] === undefined) {
      await logAttempt(correlationId, exportId, principal.id, 400, 'INVALID_SCHEMA', 'REJECTED')
      return problemResponse(400, 'INVALID_SCHEMA', `Missing required field: ${key}.`, correlationId)
    }
  }

  const idFields = ['exportId', 'approvalId', 'learningScoreId', 'studentId', 'offeringId', 'componentId', 'approvedByEmployeeId'] as const
  for (const f of idFields) {
    if (typeof parsed[f] !== 'string' || !ID_RE.test(parsed[f] as string)) {
      await logAttempt(correlationId, exportId, principal.id, 400, 'INVALID_SCHEMA', 'REJECTED')
      return problemResponse(400, 'INVALID_SCHEMA', `Invalid identifier format for field: ${f}.`, correlationId)
    }
  }

  if (
    typeof parsed.maximumScore !== 'string' ||
    !DECIMAL_2_RE.test(parsed.maximumScore) ||
    typeof parsed.score !== 'string' ||
    !DECIMAL_2_RE.test(parsed.score)
  ) {
    await logAttempt(correlationId, exportId, principal.id, 400, 'INVALID_SCHEMA', 'REJECTED')
    return problemResponse(400, 'INVALID_SCHEMA', 'maximumScore and score must be non-negative decimal strings with exactly 2 fraction digits (e.g. "42.00").', correlationId)
  }

  if (typeof parsed.scoreRevision !== 'number' || !Number.isInteger(parsed.scoreRevision) || parsed.scoreRevision < 1) {
    await logAttempt(correlationId, exportId, principal.id, 400, 'INVALID_SCHEMA', 'REJECTED')
    return problemResponse(400, 'INVALID_SCHEMA', 'scoreRevision must be a positive integer.', correlationId)
  }

  if (typeof parsed.approvedAt !== 'string' || Number.isNaN(Date.parse(parsed.approvedAt))) {
    await logAttempt(correlationId, exportId, principal.id, 400, 'INVALID_SCHEMA', 'REJECTED')
    return problemResponse(400, 'INVALID_SCHEMA', 'approvedAt must be a valid ISO-8601 timestamp.', correlationId)
  }

  const payload = parsed as unknown as AssessmentImportPayload
  const canonical = canonicalize(payload)
  const sql = getSql()

  // IR-AMS-09: Exact replay check BEFORE status checks (survives HRMS outage).
  const existingRows = (await sql`
    select import_id, export_id, score_revision, import_status, received_at, caller_principal_id, payload_canonical
    from public.assessment_import_receipts
    where export_id = ${payload.exportId}
    limit 1
  `) as Array<{
    import_id: string
    export_id: string
    score_revision: number
    import_status: string
    received_at: string
    caller_principal_id: string
    payload_canonical: string
  }>

  if (existingRows[0]) {
    const existing = existingRows[0]
    if (existing.caller_principal_id === principal.id && existing.payload_canonical === canonical) {
      await logAttempt(correlationId, payload.exportId, principal.id, 200, null, 'REPLAYED')
      return okResponse(
        {
          importId: existing.import_id,
          exportId: existing.export_id,
          scoreRevision: Number(existing.score_revision),
          importStatus: existing.import_status,
          receivedAt: new Date(existing.received_at).toISOString(),
        },
        correlationId,
        200,
      )
    }
    await logAttempt(correlationId, payload.exportId, principal.id, 409, 'IDEMPOTENCY_CONFLICT', 'REJECTED')
    return problemResponse(409, 'IDEMPOTENCY_CONFLICT', 'exportId was already accepted with different content or caller.', correlationId)
  }

  // Reference & status validations (IR-AMS-08, IR-AMS-11, IR-AMS-12).
  if (new Date(payload.approvedAt).getTime() > Date.now()) {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'APPROVAL_INVALID', 'REJECTED')
    return problemResponse(422, 'APPROVAL_INVALID', 'approvedAt cannot be in the future.', correlationId)
  }

  const studentRows = (await sql`
    select id, status from public.students where external_id = ${payload.studentId} limit 1
  `) as Array<{ id: string; status: string }>
  if (!studentRows[0]) {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'UNKNOWN_REFERENCE', 'REJECTED')
    return problemResponse(422, 'UNKNOWN_REFERENCE', 'Unknown studentId.', correlationId)
  }
  if (studentRows[0].status !== 'ACTIVE') {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'INACTIVE_RELATIONSHIP', 'REJECTED')
    return problemResponse(422, 'INACTIVE_RELATIONSHIP', 'Student is not ACTIVE.', correlationId)
  }

  const offeringRows = (await sql`
    select id, offering_status from public.classes where external_id = ${payload.offeringId} limit 1
  `) as Array<{ id: string; offering_status: string }>
  if (!offeringRows[0]) {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'UNKNOWN_REFERENCE', 'REJECTED')
    return problemResponse(422, 'UNKNOWN_REFERENCE', 'Unknown offeringId.', correlationId)
  }
  if (offeringRows[0].offering_status !== 'ACTIVE') {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'INACTIVE_RELATIONSHIP', 'REJECTED')
    return problemResponse(422, 'INACTIVE_RELATIONSHIP', 'Offering is not ACTIVE.', correlationId)
  }

  const enrollmentRows = (await sql`
    select status from public.class_enrollments
    where student_id = ${studentRows[0].id} and class_id = ${offeringRows[0].id}
    limit 1
  `) as Array<{ status: string }>
  if (!enrollmentRows[0]) {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'UNKNOWN_REFERENCE', 'REJECTED')
    return problemResponse(422, 'UNKNOWN_REFERENCE', 'No enrollment exists for this student and offering.', correlationId)
  }
  if (enrollmentRows[0].status !== 'ENROLLED') {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'INACTIVE_RELATIONSHIP', 'REJECTED')
    return problemResponse(422, 'INACTIVE_RELATIONSHIP', 'Enrollment is not ENROLLED.', correlationId)
  }

  const compRows = (await sql`
    select maximum_score, is_active from public.assessment_components
    where external_id = ${payload.componentId} and class_id = ${offeringRows[0].id}
    limit 1
  `) as Array<{ maximum_score: string | number; is_active: boolean }>
  if (!compRows[0]) {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'UNKNOWN_REFERENCE', 'REJECTED')
    return problemResponse(422, 'UNKNOWN_REFERENCE', 'Component does not exist for this offering.', correlationId)
  }
  if (!compRows[0].is_active) {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'INACTIVE_RELATIONSHIP', 'REJECTED')
    return problemResponse(422, 'INACTIVE_RELATIONSHIP', 'Assessment component is INACTIVE.', correlationId)
  }

  // POL-AMS-09: Approver HRMS employment status freshness (default 15 min).
  const policyRows = (await sql`
    select value_text from public.ams_policies where policy_id = 'POL-AMS-09' limit 1
  `) as Array<{ value_text: string }>
  const freshnessMinutes = Number(policyRows[0]?.value_text || 15)

  const empStatusRows = (await sql`
    select status, verified_at, reference_available
    from public.hrms_employee_statuses
    where employee_id = ${payload.approvedByEmployeeId}
    limit 1
  `) as Array<{ status: string; verified_at: string; reference_available: boolean }>

  const empStatus = empStatusRows[0]
  if (!empStatus || !empStatus.reference_available) {
    await logAttempt(correlationId, payload.exportId, principal.id, 503, 'DEPENDENCY_UNAVAILABLE', 'REJECTED')
    return problemResponse(503, 'DEPENDENCY_UNAVAILABLE', 'Approver employment status cannot be verified from HRMS.', correlationId)
  }

  const ageMs = Date.now() - new Date(empStatus.verified_at).getTime()
  if (ageMs > freshnessMinutes * 60 * 1000) {
    await logAttempt(correlationId, payload.exportId, principal.id, 503, 'DEPENDENCY_UNAVAILABLE', 'REJECTED')
    return problemResponse(503, 'DEPENDENCY_UNAVAILABLE', `Approver employment status is stale (> ${freshnessMinutes} min).`, correlationId)
  }

  // Employment status checked BEFORE teaching assignment (IR-AMS-11).
  if (empStatus.status !== 'ACTIVE') {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'INACTIVE_RELATIONSHIP', 'REJECTED')
    return problemResponse(422, 'INACTIVE_RELATIONSHIP', 'Approving employee is not ACTIVE in HRMS.', correlationId)
  }

  const assignmentRows = (await sql`
    select status from public.teaching_assignments
    where class_id = ${offeringRows[0].id} and hrms_employee_id = ${payload.approvedByEmployeeId}
    limit 1
  `) as Array<{ status: string }>
  if (!assignmentRows[0] || assignmentRows[0].status !== 'ACTIVE') {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'APPROVAL_INVALID', 'REJECTED')
    return problemResponse(422, 'APPROVAL_INVALID', 'Approving employee does not hold an ACTIVE assignment to this offering.', correlationId)
  }

  // Maximum compared BEFORE score bounds (M06).
  const officialMaxCents = toCents(Number(compRows[0].maximum_score).toFixed(2))
  const submittedMaxCents = toCents(payload.maximumScore)
  const scoreCents = toCents(payload.score)

  if (submittedMaxCents !== officialMaxCents) {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'COMPONENT_MAXIMUM_MISMATCH', 'REJECTED')
    return problemResponse(422, 'COMPONENT_MAXIMUM_MISMATCH', 'Submitted maximumScore does not match the official component maximum.', correlationId)
  }
  if (scoreCents < 0 || scoreCents > officialMaxCents) {
    await logAttempt(correlationId, payload.exportId, principal.id, 422, 'SCORE_OUT_OF_RANGE', 'REJECTED')
    return problemResponse(422, 'SCORE_OUT_OF_RANGE', 'Score is outside the valid range [0.00, maximumScore].', correlationId)
  }

  // Revision control (IR-AMS-10).
  const priorRows = (await sql`
    select score_revision, learning_score_id
    from public.assessment_import_receipts
    where student_external_id = ${payload.studentId}
      and offering_external_id = ${payload.offeringId}
      and component_external_id = ${payload.componentId}
    order by score_revision desc
    limit 1
  `) as Array<{ score_revision: number; learning_score_id: string }>

  const expectedRevision = priorRows[0] ? Number(priorRows[0].score_revision) + 1 : 1
  if (payload.scoreRevision !== expectedRevision) {
    await logAttempt(correlationId, payload.exportId, principal.id, 409, 'REVISION_CONFLICT', 'REJECTED')
    return problemResponse(409, 'REVISION_CONFLICT', `Expected scoreRevision ${expectedRevision}, received ${payload.scoreRevision}.`, correlationId)
  }
  if (priorRows[0] && priorRows[0].learning_score_id !== payload.learningScoreId) {
    await logAttempt(correlationId, payload.exportId, principal.id, 409, 'REVISION_CONFLICT', 'REJECTED')
    return problemResponse(409, 'REVISION_CONFLICT', 'learningScoreId does not match earlier accepted revision.', correlationId)
  }

  const importId = generateSafeId('imp')
  const receivedAt = new Date().toISOString()

  try {
    await sql`
      insert into public.assessment_import_receipts (
        import_id,
        export_id,
        approval_id,
        learning_score_id,
        caller_principal_id,
        student_external_id,
        offering_external_id,
        component_external_id,
        submitted_maximum,
        score,
        score_revision,
        approved_by_employee_id,
        approved_at,
        import_status,
        payload_canonical,
        received_at
      ) values (
        ${importId},
        ${payload.exportId},
        ${payload.approvalId},
        ${payload.learningScoreId},
        ${principal.id},
        ${payload.studentId},
        ${payload.offeringId},
        ${payload.componentId},
        ${payload.maximumScore},
        ${payload.score},
        ${payload.scoreRevision},
        ${payload.approvedByEmployeeId},
        ${new Date(payload.approvedAt).toISOString()},
        'RECEIVED_VALIDATED',
        ${canonical},
        ${receivedAt}
      )
    `
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code
    if (code === '23505') {
      await logAttempt(correlationId, payload.exportId, principal.id, 409, 'REVISION_CONFLICT', 'REJECTED')
      return problemResponse(409, 'REVISION_CONFLICT', 'Concurrent duplicate exportId or scoreRevision detected.', correlationId)
    }
    await logAttempt(correlationId, payload.exportId, principal.id, 500, 'INTERNAL_ERROR', 'REJECTED')
    return problemResponse(500, 'INTERNAL_ERROR', 'Failed to persist import receipt.', correlationId)
  }

  await logAttempt(correlationId, payload.exportId, principal.id, 201, null, 'ACCEPTED')
  return okResponse(
    {
      importId,
      exportId: payload.exportId,
      scoreRevision: payload.scoreRevision,
      importStatus: 'RECEIVED_VALIDATED',
      receivedAt,
    },
    correlationId,
    201,
  )
}
