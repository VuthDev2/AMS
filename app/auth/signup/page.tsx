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

export default function SignUpPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const router = useRouter()

  const handleSignUp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)

    if (password !== confirmPassword) {
      setError('Passwords do not match')
      return
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters')
      return
    }

    setLoading(true)

    try {
      const supabase = createClient()

      const { error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            name: fullName,
            full_name: fullName,
          },
        },
      })

      if (signUpError) {
        setError(signUpError.message)
        return
      }

      setSuccess(true)
      setTimeout(() => {
        router.push('/auth/login')
      }, 2000)
    } catch (signUpError) {
      setError(
        signUpError instanceof TypeError
          ? 'Unable to reach Neon Auth. Check your connection and Neon Auth configuration, then try again.'
          : signUpError instanceof Error
            ? signUpError.message
            : 'Could not create your account.',
      )
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <div className="relative flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_15%_10%,rgba(22,101,76,0.10),transparent_35%),linear-gradient(135deg,#f6f8f6_0%,#edf4ef_100%)] px-4 py-12 dark:bg-[radial-gradient(ellipse_at_15%_10%,rgba(20,88,66,0.22),transparent_35%),linear-gradient(135deg,#101814_0%,#17231d_100%)]">
        <AppPreferenceControls className="absolute right-4 top-4" />
        <div className="w-full max-w-md">
          <div className="rounded-3xl border border-slate-200/70 bg-white p-8 text-center shadow-[0_18px_60px_rgba(15,55,40,0.12)] dark:border-slate-700 dark:bg-slate-900">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-green-100 rounded-full mb-4">
              <svg className="w-8 h-8 text-green-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Sign Up Successful!</h2>
            <p className="text-gray-600 mb-6">
              Your account has been created. If email verification is enabled, complete it before signing in.
            </p>
            <p className="text-sm text-gray-500">Redirecting to login...</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_15%_10%,rgba(22,101,76,0.10),transparent_35%),linear-gradient(135deg,#f6f8f6_0%,#edf4ef_100%)] px-4 py-12 dark:bg-[radial-gradient(ellipse_at_15%_10%,rgba(20,88,66,0.22),transparent_35%),linear-gradient(135deg,#101814_0%,#17231d_100%)]">
      <AppPreferenceControls className="absolute right-4 top-4" />
      <div className="w-full max-w-md">
        <div className="rounded-3xl border border-white/80 bg-white/95 p-7 shadow-[0_18px_60px_rgba(15,55,40,0.12)] backdrop-blur sm:p-9 dark:border-slate-700 dark:bg-slate-900">
          <div className="text-center mb-8">
            <div className="mx-auto mb-5 inline-flex rounded-2xl bg-[#12392e] px-4 py-3 shadow-lg shadow-emerald-950/15">
              <img src="/kith-mark.png" alt="KïTH" className="h-14 w-auto object-contain" />
            </div>
            <p className="text-gray-600 mt-1"><LocalizedText>Create Your Account</LocalizedText></p>
          </div>

          <form onSubmit={handleSignUp} className="space-y-4">
            <div>
              <Label htmlFor="fullName" className="block text-sm font-medium text-gray-700 mb-2">
                <LocalizedText>Full Name</LocalizedText>
              </Label>
              <Input
                id="fullName"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-700 focus:border-transparent outline-none transition"
                placeholder="John Doe"
              />
            </div>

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
                placeholder="you@northgate.edu"
              />
            </div>

            <div>
              <Label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
                <LocalizedText>Password</LocalizedText>
              </Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-700 focus:border-transparent outline-none transition"
                placeholder="••••••••"
              />
            </div>

            <div>
              <Label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-2">
                <LocalizedText>Confirm Password</LocalizedText>
              </Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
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
              {loading ? 'Creating Account...' : 'Sign Up'}
            </Button>
          </form>

          <div className="mt-6 pt-6 border-t border-gray-200">
            <p className="text-center text-sm text-gray-600">
              Already have an account?{' '}
              <Link href="/auth/login" className="text-green-700 hover:text-green-700 font-medium">
                Sign in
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
