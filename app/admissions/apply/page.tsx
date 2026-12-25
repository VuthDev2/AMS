'use client'

import { FormEvent, useState } from 'react'
import { z } from 'zod'
import Link from 'next/link'
import { createClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PageHeader } from '@/components/ui/page-header'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'

interface ApplicationForm {
  applicant_name: string
  email: string
  phone: string
  date_of_birth: string
  program: string
  entry_term: string
  previous_school: string
  personal_statement: string
}

const applicationSchema = z.object({
  applicant_name: z.string().trim().min(2, 'Name is required').max(120),
  email: z.string().trim().email('A valid email is required').max(254),
  phone: z.string().trim().min(5, 'Phone is required').max(40),
  date_of_birth: z.string().optional().or(z.literal('')),
  program: z.string().trim().min(2, 'Program is required').max(120),
  entry_term: z.string().trim().min(2, 'Entry term is required').max(40),
  previous_school: z.string().max(160).optional().or(z.literal('')),
  personal_statement: z.string().max(3000).optional().or(z.literal('')),
})

const initialForm: ApplicationForm = {
  applicant_name: '',
  email: '',
  phone: '',
  date_of_birth: '',
  program: '',
  entry_term: '',
  previous_school: '',
  personal_statement: '',
}

export default function AdmissionsApplyPage() {
  const [form, setForm] = useState(initialForm)
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setSaving(true)

    try {
      const parsed = applicationSchema.safeParse(form)
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? 'Please check the form fields.')
        setSaving(false)
        return
      }
      const supabase = createClient()
      const { error: submitError } = await supabase.from('student_applications').insert({
        ...form,
        email: form.email.trim().toLowerCase(),
        date_of_birth: form.date_of_birth || null,
        previous_school: form.previous_school || null,
        personal_statement: form.personal_statement || null,
      })

      if (submitError) {
        setError(submitError.message)
        return
      }

      setSubmitted(true)
    } catch (submitError) {
      if (submitError instanceof TypeError) {
        setError('Could not connect to admissions. Check your connection and Neon Data API configuration.')
        return
      }
      throw submitError
    } finally {
      setSaving(false)
    }
  }

  if (submitted) {
    return (
      <main className="min-h-screen bg-[#f6f8f6] px-4 py-16 dark:bg-slate-950">
        <Card className="mx-auto max-w-xl p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-xl text-green-700">
            ✓
          </div>
          <h1 className="text-2xl font-bold text-gray-900"><LocalizedText>Application received</LocalizedText></h1>
          <p className="mt-3 text-gray-600">
            Admissions staff will review your application. Use the email address you provided if you contact the university.
          </p>
          <Link className="mt-6 inline-block font-medium text-green-700 hover:underline" href="/auth/login">
            Return to sign in
          </Link>
        </Card>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#f6f8f6] px-4 py-12 dark:bg-slate-950">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8">
          <Link href="/" className="text-sm font-medium text-green-700 hover:underline">KïTH</Link>
          <PageHeader title={<LocalizedText>Student application</LocalizedText>} description="Submit your details for review by the admissions team." />
        </div>

        <Card className="p-6 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <Label className="text-sm font-medium text-gray-700">
                Full name
                <Input required maxLength={120} value={form.applicant_name} onChange={(e) => setForm({ ...form, applicant_name: e.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2" />
              </Label>
              <Label className="text-sm font-medium text-gray-700">
                Email
                <Input required type="email" maxLength={254} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2" />
              </Label>
              <Label className="text-sm font-medium text-gray-700">
                Phone
                <Input required type="tel" maxLength={40} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2" />
              </Label>
              <Label className="text-sm font-medium text-gray-700">
                Date of birth
                <Input type="date" value={form.date_of_birth} onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2" />
              </Label>
              <Label className="text-sm font-medium text-gray-700">
                Program
                <Input required maxLength={120} value={form.program} onChange={(e) => setForm({ ...form, program: e.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2" placeholder="e.g. Computer Science" />
              </Label>
              <Label className="text-sm font-medium text-gray-700">
                Entry term
                <Input required maxLength={40} value={form.entry_term} onChange={(e) => setForm({ ...form, entry_term: e.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2" placeholder="e.g. Fall 2027" />
              </Label>
            </div>
            <Label className="block text-sm font-medium text-gray-700">
              Previous school
              <Input maxLength={160} value={form.previous_school} onChange={(e) => setForm({ ...form, previous_school: e.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2" />
            </Label>
            <Label className="block text-sm font-medium text-gray-700">
              Personal statement
              <Textarea maxLength={3000} rows={5} value={form.personal_statement} onChange={(e) => setForm({ ...form, personal_statement: e.target.value })} className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2" />
            </Label>
            {error && <Alert variant="destructive" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><AlertDescription>{error}</AlertDescription></Alert>}
            <Button type="submit" disabled={saving} className="bg-primary text-primary-foreground hover:bg-primary/90">
              {saving ? 'Submitting…' : 'Submit application'}
            </Button>
          </form>
        </Card>
      </div>
    </main>
  )
}
