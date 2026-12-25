import { createClient as createNeonClient } from '@neon/neon-js/supabase'
import { cookies } from 'next/headers'

export async function createClient() {
  const cookieStore = await cookies()
  const authUrl = process.env.NEON_AUTH_BASE_URL
  const dataApiUrl = process.env.NEON_DATA_API_URL

  if (!authUrl || !dataApiUrl) {
    throw new Error('Neon Auth and Data API URLs are required.')
  }

  const cookie = cookieStore.getAll().map(({ name, value }) => `${name}=${value}`).join('; ')

  return createNeonClient({
    auth: {
      url: authUrl,
      fetchOptions: {
        headers: { Cookie: cookie },
      },
    },
    dataApi: { url: dataApiUrl },
  })
}
