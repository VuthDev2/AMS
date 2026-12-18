'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { AppPreferenceControls, LocalizedText } from '@/components/providers/app-preferences'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const supabase = createClient()

    try {
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (signInError) {
        setError(signInError.message)
        return
      }

      const { user } = signInData
      if (!user?.email) {
        setError('Signed in, but the authentication service did not return an email address.')
        return
      }

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession({
        forceFetch: true,
      })
      if (sessionError) {
        setError(`Signed in, but your Neon session could not be refreshed: ${sessionError.message}`)
        return
      }

      const accessToken = sessionData.session?.access_token
      if (!accessToken || accessToken.split('.').length !== 3) {
        setError('Signed in, but Neon did not provide a valid token for the student system. Please try again.')
        return
      }

      const { error: profileError } = await supabase.from('users').upsert(
        {
          id: user.id,
          email: user.email,
          full_name:
            user.user_metadata?.full_name ??
            user.user_metadata?.name ??
            user.email.split('@')[0],
          role: 'STUDENT',
        },
        { onConflict: 'id', ignoreDuplicates: true },
      )

      if (profileError) {
        setError(`Signed in, but your student profile could not be initialized: ${profileError.message}`)
        return
      }

      router.push('/dashboard')
    } catch (error) {
      if (error instanceof TypeError) {
        setError('Unable to reach Neon Auth. Check your connection and Neon Auth configuration, then try again.')
      } else {
        setError(error instanceof Error ? error.message : 'Unable to complete sign-in. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_15%_10%,rgba(22,101,76,0.10),transparent_35%),linear-gradient(135deg,#f6f8f6_0%,#edf4ef_100%)] px-4 py-12 dark:bg-[radial-gradient(ellipse_at_15%_10%,rgba(20,88,66,0.22),transparent_35%),linear-gradient(135deg,#101814_0%,#17231d_100%)]">
      <AppPreferenceControls className="absolute right-4 top-4" />
      <div className="w-full max-w-md">
        <div className="rounded-3xl border border-white/80 bg-white/95 p-7 shadow-[0_18px_60px_rgba(15,55,40,0.12)] backdrop-blur sm:p-9 dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-8 text-center">
            <div className="mx-auto mb-5 inline-flex rounded-2xl bg-[#12392e] px-4 py-3 shadow-lg shadow-emerald-950/15">
              <img src="/kith-mark.png" alt="KïTH" className="h-14 w-auto object-contain" />
            </div>
            <p className="mt-1 text-sm text-gray-600"><LocalizedText>Student Management System</LocalizedText></p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <Label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
                <LocalizedText>Email Address</LocalizedText>
              </Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-700 focus:border-transparent outline-none transition"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <Label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
                <LocalizedText>Password</LocalizedText>
              </Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-700 focus:border-transparent outline-none transition"
                placeholder="••••••••"
              />
            </div>

            {error && (
              <Alert variant="destructive" className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <Button
              type="submit"
              disabled={loading}
              className="w-full bg-primary font-medium text-primary-foreground transition hover:bg-primary/90"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

          <div className="mt-6 pt-6 border-t border-gray-200">
            <p className="text-center text-sm text-gray-600">
              Don&apos;t have an account?{' '}
              <Link href="/auth/signup" className="text-green-700 hover:text-green-700 font-medium">
                Sign up
              </Link>
            </p>
            <p className="mt-3 text-center text-sm text-gray-600">
              New student?{' '}
              <Link href="/admissions/apply" className="font-medium text-green-700 hover:text-green-700">
                Apply for admission
              </Link>
            </p>
          </div>

        </div>
      </div>
    </div>
  )
}
