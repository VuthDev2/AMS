'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { canAccessPath } from '@/lib/rbac'

export default function RoleGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [status, setStatus] = useState<'loading' | 'allowed' | 'denied'>('loading')

  useEffect(() => {
    let active = true
    const check = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.replace('/auth/login')
        return
      }
      const { data: profile } = await supabase
        .from('users')
        .select('role')
        .eq('id', user.id)
        .single()

      const role = profile?.role ?? null
      if (!canAccessPath(role, pathname)) {
        if (active) setStatus('denied')
        return
      }
      if (active) setStatus('allowed')
    }
    void check()
    return () => { active = false }
  }, [pathname, router])

  if (status === 'loading') {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-500">
        <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-slate-200 border-t-green-600" />
        <span className="text-sm font-medium">Checking access…</span>
      </div>
    )
  }

  if (status === 'denied') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <Card className="w-full max-w-md p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-400">
            <span className="text-2xl font-bold">!</span>
          </div>
          <h1 className="text-xl font-bold text-gray-900">Access denied</h1>
          <p className="mt-2 text-sm text-gray-600">
            You do not have permission to view this page. If you believe this is a mistake, contact an administrator.
          </p>
          <Button className="mt-6 w-full" onClick={() => router.replace('/dashboard')}>
            Back to dashboard
          </Button>
        </Card>
      </div>
    )
  }

  return <>{children}</>
}
