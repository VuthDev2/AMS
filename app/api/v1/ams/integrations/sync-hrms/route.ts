import { NextResponse } from 'next/server'
import { createClient } from '@/lib/neon/server'
import { syncAllHrmsProjections } from '@/lib/integration/hrms-consumer'

export async function POST() {
  const neon = await createClient()
  const { data: { user } } = await neon.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  const { data: profile } = await neon.from('users').select('role').eq('id', user.id).single()
  if (!profile || !['ADMIN', 'STAFF', 'HOD'].includes(profile.role)) {
    return NextResponse.json({ error: 'Forbidden: officer or admin role required.' }, { status: 403 })
  }

  const results = await syncAllHrmsProjections()
  return NextResponse.json({ results })
}
