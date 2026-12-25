'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { createClient } from '@/lib/neon/client'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { ShieldCheck } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'

interface Verification {
  verification_code: string
  issued_at: string
  notes: string | null
  student_id_number: string | null
  student_name: string | null
  program: string | null
}

export default function VerifyTranscriptPage() {
  const params = useParams()
  const code = String(params?.code ?? '')
  const [data, setData] = useState<Verification | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      const supabase = createClient()
      const { data: result, error: queryError } = await supabase.rpc('get_transcript_verification', { p_code: code })
      if (queryError) setError(queryError.message)
      else if (!result) setError('Transcript not found or invalid verification code.')
      else setData(result as Verification)
      setLoading(false)
    }
    if (code) void load()
  }, [code])

  if (loading) return <div className="mx-auto max-w-lg p-8 text-gray-600">Verifying transcript…</div>

  return (
    <div className="mx-auto max-w-lg p-6">
      <Card className="p-8 text-center">
        <ShieldCheck className="mx-auto h-12 w-12 text-green-700" />
        <h1 className="mt-4 text-2xl font-bold text-gray-900"><LocalizedText>Transcript Verification</LocalizedText></h1>
        {error ? (
          <Alert variant="destructive" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertDescription>{error}</AlertDescription></Alert>
        ) : data ? (
          <div className="mt-6 space-y-2 text-left">
            <p className="text-sm text-gray-600"><span className="font-semibold text-gray-900">Student:</span> {data.student_name}</p>
            <p className="text-sm text-gray-600"><span className="font-semibold text-gray-900">Student ID:</span> {data.student_id_number}</p>
            <p className="text-sm text-gray-600"><span className="font-semibold text-gray-900">Program:</span> {data.program}</p>
            <p className="text-sm text-gray-600"><span className="font-semibold text-gray-900">Issued:</span> {new Date(data.issued_at).toLocaleString()}</p>
            <p className="text-sm text-gray-600"><span className="font-semibold text-gray-900">Code:</span> {data.verification_code}</p>
            {data.notes && <p className="text-sm text-gray-600"><span className="font-semibold text-gray-900">Notes:</span> {data.notes}</p>}
            <p className="mt-4 text-center text-sm font-medium text-green-700">Verified authentic</p>
          </div>
        ) : null}
      </Card>
    </div>
  )
}
