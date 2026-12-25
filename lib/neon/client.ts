import { createClient as createNeonClient } from '@neon/neon-js/supabase'

export function createClient() {
  const dataApiUrl = process.env.NEXT_PUBLIC_NEON_DATA_API_URL

  if (!dataApiUrl) {
    throw new Error('The Neon Data API URL is required.')
  }

  return createNeonClient({
    auth: {
      url: new URL('/api/auth', window.location.origin).toString(),
      allowAnonymous: true,
    },
    dataApi: {
      url: dataApiUrl,
    },
  })
}
