/**
 * DOC03 / PUB03 Contract Smoke Test for /api/v1/ams/*
 * Usage:
 *   node scripts/test-doc03-contract.mjs [baseUrl] [optionalBearerToken]
 */
const baseUrl = (process.argv[2] || 'http://localhost:3000').replace(/\/+$/, '')
const token = process.argv[3] || ''

const providerPaths = [
  '/api/v1/ams/students',
  '/api/v1/ams/enrollments',
  '/api/v1/ams/teaching-assignments',
  '/api/v1/ams/course-offerings',
  '/api/v1/ams/class-sessions',
]

let passed = 0
let failed = 0

function assert(cond, label) {
  if (cond) {
    console.log(`PASS: ${label}`)
    passed += 1
  } else {
    console.error(`FAIL: ${label}`)
    failed += 1
  }
}

async function run() {
  // 1. Unauthenticated calls MUST return 401 INVALID_CREDENTIAL + DOC03 headers (IR-AMS-01).
  for (const path of providerPaths) {
    const res = await fetch(`${baseUrl}${path}`)
    const body = await res.json().catch(() => ({}))
    assert(res.status === 401, `${path} unauthenticated -> HTTP 401 (got ${res.status})`)
    assert(body.code === 'INVALID_CREDENTIAL', `${path} -> code INVALID_CREDENTIAL (got ${body.code})`)
    assert(res.headers.get('x-kit-contract-version') === '1.0.0', `${path} -> X-KIT-Contract-Version: 1.0.0`)
    assert(Boolean(res.headers.get('x-correlation-id')), `${path} -> X-Correlation-ID present`)
    assert(res.headers.get('cache-control') === 'no-store', `${path} -> Cache-Control: no-store`)
  }

  // 2. INT07 unauthenticated POST MUST return 401 INVALID_CREDENTIAL.
  const int07Res = await fetch(`${baseUrl}/api/v1/ams/assessment-imports`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  })
  const int07Body = await int07Res.json().catch(() => ({}))
  assert(int07Res.status === 401 && int07Body.code === 'INVALID_CREDENTIAL', `INT07 unauthenticated -> 401 INVALID_CREDENTIAL`)

  // 3. Optional authenticated checks if token provided.
  if (token) {
    const noVerRes = await fetch(`${baseUrl}/api/v1/ams/students`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const noVerBody = await noVerRes.json().catch(() => ({}))
    assert(noVerRes.status === 400 && noVerBody.code === 'MISSING_CONTRACT_VERSION', `Missing version header -> 400 MISSING_CONTRACT_VERSION`)

    const badVerRes = await fetch(`${baseUrl}/api/v1/ams/students`, {
      headers: { Authorization: `Bearer ${token}`, 'X-KIT-Contract-Version': '2.0.0' },
    })
    const badVerBody = await badVerRes.json().catch(() => ({}))
    assert(badVerRes.status === 409 && badVerBody.code === 'CONTRACT_VERSION_UNSUPPORTED', `Version 2.0.0 -> 409 CONTRACT_VERSION_UNSUPPORTED`)

    const okRes = await fetch(`${baseUrl}/api/v1/ams/students?pageSize=2`, {
      headers: { Authorization: `Bearer ${token}`, 'X-KIT-Contract-Version': '1.0.0' },
    })
    const okBody = await okRes.json().catch(() => ({}))
    assert(okRes.status === 200 && Array.isArray(okBody.items) && Boolean(okBody.snapshotId), `Valid listStudents -> 200 StudentPage snapshot`)
  } else {
    console.log('INFO: Pass a valid LMS Bearer token as arg 2 to also run authenticated contract checks.')
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
