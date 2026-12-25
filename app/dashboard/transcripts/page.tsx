'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { QrCode } from 'lucide-react'
import { firstRelation, type Relationship } from '@/lib/neon/relations'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { PageHeader } from '@/components/ui/page-header'
import { EmptyState } from '@/components/ui/empty-state'

interface StudentOption {
  id: string
  student_id_number: string | null
  user: Relationship<{ full_name: string }>
}

interface Transcript {
  id: string
  student_id: string
  verification_code: string
  issued_at: string
  notes: string | null
  students?: Relationship<{ student_id_number: string | null; users?: Relationship<{ full_name: string }> }>
}

export default function TranscriptsPage() {
  const [students, setStudents] = useState<StudentOption[]>([])
  const [transcripts, setTranscripts] = useState<Transcript[]>([])
  const [selectedStudent, setSelectedStudent] = useState('')
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const load = async () => {
    const supabase = createClient()
    const [{ data: studentData }, { data: transcriptData }] = await Promise.all([
      supabase.from('students').select('id, student_id_number, user:users(full_name)').order('student_id_number'),
      supabase.from('transcripts').select('id, student_id, verification_code, issued_at, notes, students(student_id_number, users(full_name))').order('issued_at', { ascending: false }),
    ])
    setStudents((studentData as StudentOption[]) ?? [])
    setTranscripts((transcriptData as Transcript[]) ?? [])
    setLoading(false)
  }

  useEffect(() => { void load() }, [])

  const issue = async () => {
    if (!selectedStudent) return
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    const code = crypto.randomUUID()
    const { error: insertError } = await supabase.from('transcripts').insert({
      student_id: selectedStudent,
      verification_code: code,
      issued_by: user?.id ?? null,
      notes: notes.trim() || null,
    })
    if (insertError) setError(insertError.message)
    else {
      setNotes('')
      setMessage('Transcript issued.')
      await load()
    }
    setSaving(false)
  }

  if (loading) return <div className="w-full p-8 text-gray-600"><Spinner className="mr-2 inline-block align-middle" /> Loading transcripts…</div>

  return (
    <div className="w-full px-4 py-5 sm:p-6">
      <PageHeader title={<LocalizedText>Transcripts & Certificates</LocalizedText>} description="Issue verifiable transcripts with QR codes." />
      {error && <Alert variant="destructive" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertDescription>{error}</AlertDescription></Alert>}
      {message && <Alert variant="success" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800"><AlertDescription>{message}</AlertDescription></Alert>}

      <Card className="mb-6 p-5">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Issue transcript</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select value={selectedStudent} onChange={(e) => setSelectedStudent(e.target.value)} className="rounded-lg border border-gray-300 px-3 py-2">
            <option value="">Select student</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.student_id_number || 'No ID'} · {firstRelation(s.user)?.full_name || 'Student'}</option>)}
          </Select>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" className="rounded-lg border border-gray-300 px-3 py-2" />
        </div>
        <Button disabled={saving || !selectedStudent} onClick={() => void issue()} className="mt-4 bg-green-700 text-white hover:bg-green-800">{saving ? 'Issuing…' : 'Issue transcript'}</Button>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {transcripts.map((t) => {
          const url = typeof window !== 'undefined' ? `${window.location.origin}/verify/${t.verification_code}` : ''
          const student = firstRelation(t.students)
          return (
            <Card key={t.id} className="p-5">
              <div className="flex items-start gap-4">
                <img src={url ? `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(url)}` : ''} alt="QR code" className="h-[120px] w-[120px] border border-gray-200" />
                <div>
                  <p className="font-semibold text-gray-900">{firstRelation(student?.users)?.full_name || 'Student'}</p>
                  <p className="text-sm text-gray-600">{student?.student_id_number || 'No ID'}</p>
                  <p className="mt-2 text-xs text-gray-500">Issued {new Date(t.issued_at).toLocaleString()}</p>
                  <p className="mt-1 break-all text-xs text-green-700">{t.verification_code}</p>
                  {t.notes && <p className="mt-2 text-xs text-gray-600">{t.notes}</p>}
                </div>
              </div>
            </Card>
          )
        })}
        {transcripts.length === 0 && <EmptyState title="No transcripts issued yet." className="md:col-span-2" />}
      </div>
    </div>
  )
}
