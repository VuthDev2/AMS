'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Award, CircleDollarSign, Clock, Percent, Printer, ReceiptText, Wallet } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { AcademicHeader } from '@/components/ui/academic-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { LocalizedText } from '@/components/providers/app-preferences'
import { firstRelation, type Relationship } from '@/lib/supabase/relations'

interface StudentOption {
  id: string
  student_id_number: string | null
  user: Relationship<{ full_name: string }>
}

interface Payment {
  id: string
  amount: number
  payment_method: string
  reference: string | null
  paid_at: string
}

interface Invoice {
  id: string
  student_id: string
  description: string
  term: string
  amount: number
  due_date: string | null
  student: Relationship<StudentOption>
  payments: Payment[] | null
}

interface AcademicTerm {
  name: string
  starts_on: string
  ends_on: string
}

interface Scholarship {
  id: string
  student_id: string
  title: string
  discount_type: 'PERCENT' | 'FIXED'
  discount_value: number
  term: string | null
  status: 'ACTIVE' | 'SUSPENDED'
  student?: Relationship<StudentOption>
}

interface ReceiptPreview {
  receiptNumber: string
  studentName: string
  studentIdNumber: string
  term: string
  description: string
  invoiceAmount: number
  paymentAmount: number
  paymentMethod: string
  reference: string | null
  paidAt: string
  remainingBalance: number
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

function money(value: number) {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatIsoDate(value: string) {
  const date = new Date(`${value}T00:00:00`)
  return `${date.getDate()} ${date.toLocaleDateString('en-US', { month: 'short' })} ${date.getFullYear()}`
}

export default function FeesPage() {
  const [role, setRole] = useState('')
  const [userId, setUserId] = useState('')
  const [students, setStudents] = useState<StudentOption[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [term, setTerm] = useState<AcademicTerm | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, { amount: string; method: string; reference: string }>>({})
  const [invoiceForm, setInvoiceForm] = useState({ student_id: '', description: '', term: '', amount: '', due_date: '' })
  const [scholarships, setScholarships] = useState<Scholarship[]>([])
  const [scholarshipForm, setScholarshipForm] = useState({
    student_id: '',
    title: '',
    discount_type: 'PERCENT' as 'PERCENT' | 'FIXED',
    discount_value: '',
    term: '',
  })
  const [receiptPreview, setReceiptPreview] = useState<ReceiptPreview | null>(null)
  const isStaff = ['ADMIN', 'STAFF', 'HOD'].includes(role)

  const loadData = useCallback(async () => {
    setError(null)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setError('Sign in to view fee records.')
      setLoading(false)
      return
    }
    setUserId(user.id)
    const { data: profile, error: profileError } = await supabase.from('users').select('role').eq('id', user.id).single()
    if (profileError || !profile) {
      setError(profileError?.message ?? 'Your user profile could not be found.')
      setLoading(false)
      return
    }
    setRole(profile.role)

    const { data: termData } = await supabase
      .from('academic_terms')
      .select('name, starts_on, ends_on')
      .eq('is_current', true)
      .maybeSingle()
    if (termData) setTerm(termData as AcademicTerm)

    let studentId: string | null = null
    if (profile.role === 'STUDENT') {
      const { data: student, error: studentError } = await supabase.from('students').select('id').eq('user_id', user.id).single()
      if (studentError || !student) {
        setError(studentError?.message ?? 'No student profile is linked to your account.')
        setLoading(false)
        return
      }
      studentId = student.id
    } else if (!['ADMIN', 'STAFF', 'HOD'].includes(profile.role)) {
      setError('Fee records are available to students and finance staff.')
      setLoading(false)
      return
    }

    if (['ADMIN', 'STAFF', 'HOD'].includes(profile.role)) {
      const { data: studentData, error: studentsError } = await supabase
        .from('students')
        .select('id, student_id_number, user:users(full_name)')
        .order('student_id_number')
      if (studentsError) {
        setError(studentsError.message)
        setLoading(false)
        return
      }
      const studentRows = (studentData as StudentOption[]) ?? []
      setStudents(studentRows)
      setInvoiceForm((current) => ({ ...current, student_id: current.student_id || studentRows[0]?.id || '' }))
      setScholarshipForm((current) => ({ ...current, student_id: current.student_id || studentRows[0]?.id || '' }))
    }

    let query = supabase
      .from('fee_invoices')
      .select('id, student_id, description, term, amount, due_date, student:students(id, student_id_number, user:users(full_name)), payments:fee_payments(id, amount, payment_method, reference, paid_at)')
      .order('created_at', { ascending: false })
    if (studentId) query = query.eq('student_id', studentId)
    const { data, error: invoiceError } = await query
    if (invoiceError) setError(invoiceError.message)
    else setInvoices((data as Invoice[]) ?? [])

    let schQuery = supabase
      .from('scholarships')
      .select('id, student_id, title, discount_type, discount_value, term, status, student:students(id, student_id_number, user:users(full_name))')
      .order('created_at', { ascending: false })
    if (studentId) schQuery = schQuery.eq('student_id', studentId)
    const { data: schData } = await schQuery
    if (schData) setScholarships((schData as Scholarship[]) ?? [])

    setLoading(false)
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const createInvoice = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: insertError } = await supabase.from('fee_invoices').insert({
      student_id: invoiceForm.student_id,
      description: invoiceForm.description.trim(),
      term: invoiceForm.term.trim(),
      amount: Number(invoiceForm.amount),
      due_date: invoiceForm.due_date || null,
      created_by: userId,
    })
    if (insertError) setError(insertError.message)
    else {
      setMessage('Fee invoice created.')
      setInvoiceForm((current) => ({ ...current, description: '', amount: '', due_date: '' }))
      await loadData()
    }
    setSaving(false)
  }

  const recordPayment = async (invoice: Invoice) => {
    const draft = paymentDrafts[invoice.id]
    const amount = Number(draft?.amount)
    const outstanding = Number(invoice.amount) - (invoice.payments ?? []).reduce((sum, payment) => sum + Number(payment.amount), 0)
    if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding) {
      setError(`Enter a payment greater than zero and no more than the remaining balance (${outstanding.toFixed(2)}).`)
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: paymentError } = await supabase.rpc('record_fee_payment', {
      p_invoice_id: invoice.id,
      p_amount: amount,
      p_payment_method: draft.method || 'CASH',
      p_reference: draft.reference.trim() || null,
    })
    if (paymentError) setError(paymentError.message)
    else {
      setMessage('Payment recorded.')
      setPaymentDrafts((current) => ({ ...current, [invoice.id]: { ...current[invoice.id], amount: '', reference: '' } }))
      await loadData()
    }
    setSaving(false)
  }

  const createScholarship = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isStaff) return
    setSaving(true)
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error: schError } = await supabase.from('scholarships').insert({
      student_id: scholarshipForm.student_id,
      title: scholarshipForm.title.trim(),
      discount_type: scholarshipForm.discount_type,
      discount_value: Number(scholarshipForm.discount_value),
      term: scholarshipForm.term.trim() || null,
      awarded_by: userId || null,
    })
    if (schError) setError(schError.message)
    else {
      setMessage('Scholarship awarded.')
      setScholarshipForm((current) => ({ ...current, title: '', discount_value: '' }))
      await loadData()
    }
    setSaving(false)
  }

  const toggleScholarshipStatus = async (scholarship: Scholarship) => {
    if (!isStaff) return
    const nextStatus = scholarship.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
    const supabase = createClient()
    const { error: updateError } = await supabase
      .from('scholarships')
      .update({ status: nextStatus })
      .eq('id', scholarship.id)
    if (updateError) setError(updateError.message)
    else {
      setScholarships((prev) => prev.map((s) => (s.id === scholarship.id ? { ...s, status: nextStatus } : s)))
    }
  }

  const totals = useMemo(() => {
    let invoiced = 0
    let collected = 0
    invoices.forEach((invoice) => {
      invoiced += Number(invoice.amount)
      collected += (invoice.payments ?? []).reduce((sum, payment) => sum + Number(payment.amount), 0)
    })
    const outstanding = Math.max(0, invoiced - collected)
    return {
      invoiced,
      collected,
      outstanding,
      rate: invoiced > 0 ? Math.round((collected / invoiced) * 100) : 0,
    }
  }, [invoices])

  const statCards = isStaff
    ? [
        { label: 'Total invoiced', value: money(totals.invoiced), helper: `${invoices.length} ${invoices.length === 1 ? 'invoice' : 'invoices'} on record`, icon: ReceiptText },
        { label: 'Collected', value: money(totals.collected), helper: 'Payments received', icon: Wallet },
        { label: 'Outstanding', value: money(totals.outstanding), helper: 'Balance still due', icon: Clock },
        { label: 'Collection rate', value: `${totals.rate}%`, helper: 'Of total invoiced', icon: Percent },
      ]
    : [
        { label: 'My invoices', value: String(invoices.length), helper: term ? term.name : 'All terms', icon: ReceiptText },
        { label: 'Amount billed', value: money(totals.invoiced), helper: 'Total charges', icon: CircleDollarSign },
        { label: 'Paid to date', value: money(totals.collected), helper: 'Payments recorded', icon: Wallet },
        { label: 'Outstanding', value: money(totals.outstanding), helper: totals.outstanding === 0 ? 'Paid in full' : 'Balance still due', icon: Clock },
      ]

  if (loading) {
    return <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8"><div className="flex items-center gap-2 py-10 text-sm text-slate-600 dark:text-slate-400"><Spinner /> Loading fee records…</div></div>
  }

  return (
    <div className="w-full px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
      <AcademicHeader
        title={<LocalizedText>{isStaff ? 'Fees & payments' : 'My fees'}</LocalizedText>}
        description={isStaff
          ? 'Create fee invoices and record payments made to the university.'
          : 'Review your fee balances and recorded payments for the current term.'}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {statCards.map((stat) => {
          const Icon = stat.icon
          return (
            <Card key={stat.label} className="p-3.5 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium sm:text-[13px] text-slate-600 dark:text-slate-400">{stat.label}</p>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-3 truncate text-2xl font-semibold leading-none sm:text-[1.75rem] tracking-tight text-slate-900 dark:text-slate-100">{stat.value}</p>
              <p className="mt-1.5 text-[11px] leading-4 sm:mt-2 sm:text-xs sm:leading-5 text-slate-500 dark:text-slate-400">{stat.helper}</p>
            </Card>
          )
        })}
      </div>

      {error && <Alert variant="destructive" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40"><AlertDescription>{error}</AlertDescription></Alert>}
      {message && <Alert variant="success" className="mt-5 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800 dark:border-green-900 dark:bg-green-950/40"><AlertDescription>{message}</AlertDescription></Alert>}

      {isStaff && (
        <Card className="mt-5 p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <ReceiptText className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Create fee invoice</h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Issue a charge against a student account.</p>
            </div>
          </div>
          <form onSubmit={createInvoice} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <Label htmlFor="invoice-student" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Student</Label>
              <Select id="invoice-student" required value={invoiceForm.student_id} onChange={(e) => setInvoiceForm({ ...invoiceForm, student_id: e.target.value })}>
                <option value="">Select student</option>
                {students.map((student) => <option key={student.id} value={student.id}>{student.student_id_number || 'No ID'} · {firstRelation(student.user)?.full_name || 'Student'}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="invoice-description" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Description</Label>
              <Input id="invoice-description" required maxLength={120} value={invoiceForm.description} onChange={(e) => setInvoiceForm({ ...invoiceForm, description: e.target.value })} placeholder="Tuition fee" />
            </div>
            <div>
              <Label htmlFor="invoice-term" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Term</Label>
              <Input id="invoice-term" required maxLength={40} value={invoiceForm.term} onChange={(e) => setInvoiceForm({ ...invoiceForm, term: e.target.value })} placeholder="Fall 2026" />
            </div>
            <div>
              <Label htmlFor="invoice-amount" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Amount</Label>
              <Input id="invoice-amount" required type="number" min="0.01" step="0.01" value={invoiceForm.amount} onChange={(e) => setInvoiceForm({ ...invoiceForm, amount: e.target.value })} placeholder="0.00" />
            </div>
            <div className="lg:col-span-2">
              <Label htmlFor="invoice-due" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Due date</Label>
              <Input id="invoice-due" type="date" value={invoiceForm.due_date} onChange={(e) => setInvoiceForm({ ...invoiceForm, due_date: e.target.value })} />
            </div>
            <div className="flex items-end lg:col-span-3">
              <Button disabled={saving || students.length === 0} className="bg-emerald-800 text-white hover:bg-emerald-900">{saving ? 'Saving…' : 'Create invoice'}</Button>
            </div>
          </form>
        </Card>
      )}

      {receiptPreview && (
        <Card className="mt-5 border-2 border-[#17634e] bg-white p-6 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3 print:hidden dark:border-slate-800">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#17634e] dark:text-emerald-400">
              Official Payment Receipt
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" onClick={() => window.print()} className="gap-1.5 bg-[#17634e] text-white hover:bg-[#124d3d]">
                <Printer className="h-4 w-4" />
                Print Receipt
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setReceiptPreview(null)}>
                Close
              </Button>
            </div>
          </div>
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#17634e]">Kirirom Institute of Technology</p>
                <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">Tuition & Fee Payment Receipt</h3>
              </div>
              <div className="text-right font-mono text-xs text-slate-600 dark:text-slate-300">
                <p>Receipt #: {receiptPreview.receiptNumber}</p>
                <p>Date: {formatDate(receiptPreview.paidAt)}</p>
              </div>
            </div>
            <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/40">
              <div>
                <p className="text-xs text-slate-500">Student</p>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{receiptPreview.studentName}</p>
                <p className="text-xs text-slate-500">{receiptPreview.studentIdNumber}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Invoice & Term</p>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{receiptPreview.description}</p>
                <p className="text-xs text-slate-500">{receiptPreview.term}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Amount Paid ({receiptPreview.paymentMethod.replace('_', ' ')})</p>
                <p className="text-lg font-bold text-[#17634e] dark:text-emerald-400">{money(receiptPreview.paymentAmount)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Remaining Balance</p>
                <p className="text-lg font-bold text-slate-900 dark:text-slate-100">{money(receiptPreview.remainingBalance)}</p>
              </div>
            </div>
            {receiptPreview.reference && (
              <p className="text-xs text-slate-500">Reference: {receiptPreview.reference}</p>
            )}
          </div>
        </Card>
      )}

      {/* Scholarships & Fee Waivers */}
      <Card className="mt-5 p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <Award className="h-[18px] w-[18px]" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Scholarships & Fee Waivers</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isStaff ? 'Award merit or need-based tuition scholarships to students.' : 'Active scholarships and fee waivers applied to your account.'}
            </p>
          </div>
        </div>

        {isStaff && (
          <form onSubmit={createScholarship} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <Label htmlFor="sch-student" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">Student</Label>
              <Select id="sch-student" required value={scholarshipForm.student_id} onChange={(e) => setScholarshipForm({ ...scholarshipForm, student_id: e.target.value })}>
                <option value="">Select student</option>
                {students.map((student) => <option key={student.id} value={student.id}>{student.student_id_number || 'No ID'} · {firstRelation(student.user)?.full_name || 'Student'}</option>)}
              </Select>
            </div>
            <div>
              <Label htmlFor="sch-title" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">Scholarship Title</Label>
              <Input id="sch-title" required value={scholarshipForm.title} onChange={(e) => setScholarshipForm({ ...scholarshipForm, title: e.target.value })} placeholder="Merit Scholarship" />
            </div>
            <div>
              <Label htmlFor="sch-type" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">Type</Label>
              <Select id="sch-type" value={scholarshipForm.discount_type} onChange={(e) => setScholarshipForm({ ...scholarshipForm, discount_type: e.target.value as 'PERCENT' | 'FIXED' })}>
                <option value="PERCENT">Percent (%)</option>
                <option value="FIXED">Fixed Amount</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="sch-value" className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">Value</Label>
              <Input id="sch-value" required type="number" min="0.01" step="0.01" value={scholarshipForm.discount_value} onChange={(e) => setScholarshipForm({ ...scholarshipForm, discount_value: e.target.value })} placeholder="50" />
            </div>
            <div className="flex items-end">
              <Button disabled={saving || students.length === 0} className="w-full bg-emerald-800 text-white hover:bg-emerald-900">Award</Button>
            </div>
          </form>
        )}

        {scholarships.length > 0 ? (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {scholarships.map((sch) => {
              const st = firstRelation(sch.student)
              return (
                <div key={sch.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{sch.title}</p>
                    <p className="truncate text-xs text-slate-500">
                      {isStaff ? `${firstRelation(st?.user)?.full_name || 'Student'} · ` : ''}
                      {sch.discount_type === 'PERCENT' ? `${sch.discount_value}% off` : `${money(Number(sch.discount_value))} waiver`}
                      {sch.term ? ` · ${sch.term}` : ''}
                    </p>
                  </div>
                  {isStaff ? (
                    <button
                      type="button"
                      onClick={() => void toggleScholarshipStatus(sch)}
                      className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold ${
                        sch.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                      }`}
                    >
                      {sch.status}
                    </button>
                  ) : (
                    <Badge variant={sch.status === 'ACTIVE' ? 'success' : 'secondary'}>{sch.status}</Badge>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-500">No scholarships recorded yet.</p>
        )}
      </Card>

      <div className="mt-4 sm:mt-6 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">Invoices</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{invoices.length} {invoices.length === 1 ? 'invoice' : 'invoices'} on record</p>
        </div>
      </div>

      {invoices.length === 0 ? (
        <Card className="mt-4 p-10 text-center">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No fee invoices found</p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isStaff ? 'Create an invoice above to start tracking student balances.' : 'Invoices issued to you will appear here.'}
          </p>
        </Card>
      ) : (
        <div className="mt-4 space-y-4">
          {invoices.map((invoice) => {
            const payments = invoice.payments ?? []
            const amount = Number(invoice.amount)
            const paid = payments.reduce((sum, payment) => sum + Number(payment.amount), 0)
            const balance = Math.max(0, amount - paid)
            const progress = amount > 0 ? Math.min(100, Math.round((paid / amount) * 100)) : 0
            const student = firstRelation(invoice.student)
            const overdue = balance > 0 && invoice.due_date ? new Date(`${invoice.due_date}T00:00:00`) < new Date() : false
            const status = balance === 0 ? 'Paid' : overdue ? 'Overdue' : paid > 0 ? 'Partially paid' : 'Unpaid'
            const statusVariant = balance === 0 ? 'success' : overdue ? 'destructive' : paid > 0 ? 'warning' : 'secondary'
            return (
              <Card key={invoice.id} className="p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <ReceiptText className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">{invoice.description}</h3>
                        <Badge variant={statusVariant}>{status}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {firstRelation(student?.user)?.full_name || 'Student'}
                        {student?.student_id_number ? ` · ${student.student_id_number}` : ''}
                        {' · '}{invoice.term}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                        {invoice.due_date ? `Due ${formatIsoDate(invoice.due_date)}` : 'No due date'}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 md:text-right">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Outstanding</p>
                    <p className="mt-0.5 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">{money(balance)}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{money(paid)} of {money(amount)} paid</p>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className={`h-full rounded-full ${balance === 0 ? 'bg-emerald-700' : overdue ? 'bg-red-500' : 'bg-amber-500'}`} style={{ width: `${progress}%` }} />
                  </div>
                </div>

                {payments.length > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Recorded payments</p>
                    <div className="space-y-1.5">
                      {payments.map((payment) => (
                        <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <span>
                            {money(Number(payment.amount))} · {payment.payment_method.replace('_', ' ')} · {formatDate(payment.paid_at)}{payment.reference ? ` · Ref ${payment.reference}` : ''}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setReceiptPreview({
                                receiptNumber: payment.id.slice(0, 8).toUpperCase(),
                                studentName: firstRelation(student?.user)?.full_name || 'Student',
                                studentIdNumber: student?.student_id_number || '—',
                                term: invoice.term,
                                description: invoice.description,
                                invoiceAmount: amount,
                                paymentAmount: Number(payment.amount),
                                paymentMethod: payment.payment_method,
                                reference: payment.reference,
                                paidAt: payment.paid_at,
                                remainingBalance: balance,
                              })
                            }
                            className="h-7 gap-1 px-2 text-[11px]"
                          >
                            <Printer className="h-3 w-3" />
                            Receipt
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {isStaff && balance > 0 && (
                  <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Record a payment</p>
                    <div className="grid gap-2 sm:grid-cols-[1fr_160px_1fr_auto]">
                      <Input type="number" min="0.01" max={balance} step="0.01" value={paymentDrafts[invoice.id]?.amount ?? ''} onChange={(e) => setPaymentDrafts((current) => ({ ...current, [invoice.id]: { amount: e.target.value, method: current[invoice.id]?.method || 'CASH', reference: current[invoice.id]?.reference || '' } }))} placeholder="Payment amount" aria-label="Payment amount" />
                      <Select aria-label="Payment method" value={paymentDrafts[invoice.id]?.method || 'CASH'} onChange={(e) => setPaymentDrafts((current) => ({ ...current, [invoice.id]: { amount: current[invoice.id]?.amount || '', method: e.target.value, reference: current[invoice.id]?.reference || '' } }))}>
                        <option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option><option value="CARD">Card</option><option value="OTHER">Other</option>
                      </Select>
                      <Input maxLength={80} value={paymentDrafts[invoice.id]?.reference ?? ''} onChange={(e) => setPaymentDrafts((current) => ({ ...current, [invoice.id]: { amount: current[invoice.id]?.amount || '', method: current[invoice.id]?.method || 'CASH', reference: e.target.value } }))} placeholder="Receipt/reference (optional)" aria-label="Payment reference" />
                      <Button disabled={saving} onClick={() => void recordPayment(invoice)} className="bg-emerald-800 text-white hover:bg-emerald-900">{saving ? 'Saving…' : 'Record payment'}</Button>
                    </div>
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
