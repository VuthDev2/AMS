'use client'

import { useEffect } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Spinner } from '@/components/ui/spinner'

export default function Page() {
  const router = useRouter()

  useEffect(() => {
    const checkAuth = async () => {
      const supabase = createClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (session) {
        router.push('/dashboard')
      } else {
        router.push('/auth/login')
      }
    }

    checkAuth()
  }, [router])

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-green-50/60 flex items-center justify-center">
      <div className="text-center">
        <div className="mx-auto mb-4 inline-flex rounded-2xl bg-[#12392e] p-3 shadow-lg">
          <Image src="/kith-mark.png" alt="KïTH" width={414} height={518} className="h-14 w-auto object-contain" />
        </div>
        <Spinner className="mx-auto text-green-600" size="lg" />
        <p className="mt-3 text-slate-500">Loading…</p>
      </div>
    </div>
  )
}
