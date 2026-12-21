'use client'

import { FormEvent, useState } from 'react'
import { Bot, Send, Sparkles, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { firstRelation, type Relationship } from '@/lib/supabase/relations'

interface ChatMessage {
  id: string
  sender: 'user' | 'assistant'
  text: string
}

const QUICK_PROMPTS = [
  'What is my GPA?',
  'When is my fee due?',
  'What is my attendance?',
  'When is my next exam?',
]

export default function SmartAssistant() {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'Hi! I am the KïTH Role-Aware Assistant. Ask me about your GPA, fee balance, attendance, exams, or graduation status.',
    },
  ])

  const answerQuery = async (question: string): Promise<string> => {
    const q = question.toLowerCase()
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return 'Please sign in to access your academic records.'

    const { data: profile } = await supabase.from('users').select('role, full_name').eq('id', user.id).single()
    const role = profile?.role || 'STUDENT'

    if (q.includes('gpa') || q.includes('grade')) {
      if (role !== 'STUDENT') {
        const { count } = await supabase.from('course_grades').select('id', { count: 'exact', head: true })
        return `As ${role}, you have access to ${count ?? 0} grade record(s). Open Grades from the navbar to manage or review them.`
      }
      const { data: student } = await supabase.from('students').select('id').eq('user_id', user.id).maybeSingle()
      if (!student) return 'No student profile is linked to your account.'
      const { data: grades } = await supabase
        .from('course_grades')
        .select('score, max_score, course:classes(credits)')
        .eq('student_id', student.id)
      let credits = 0
      let points = 0
      for (const row of (grades || []) as Array<{ score: number; max_score: number; course?: Relationship<{ credits?: number | null }> }>) {
        const pct = Number(row.max_score) > 0 ? (Number(row.score) / Number(row.max_score)) * 100 : 0
        if (pct >= 60) {
          const c = Number(firstRelation(row.course)?.credits ?? 3)
          const gp = pct >= 90 ? 4 : pct >= 80 ? 3 : pct >= 70 ? 2 : 1
          credits += c
          points += gp * c
        }
      }
      const cgpa = credits > 0 ? (points / credits).toFixed(2) : '0.00'
      return `Your current CGPA is ${cgpa} across ${credits} completed credit(s).`
    }

    if (q.includes('fee') || q.includes('due') || q.includes('balance') || q.includes('pay')) {
      if (role !== 'STUDENT') {
        const { count } = await supabase.from('fee_invoices').select('id', { count: 'exact', head: true })
        return `There are ${count ?? 0} fee invoice(s) visible to your ${role} account. Open Fees & Payments to review balances and print receipts.`
      }
      const { data: student } = await supabase.from('students').select('id').eq('user_id', user.id).maybeSingle()
      if (!student) return 'No student profile is linked to your account.'
      const { data: invoices } = await supabase
        .from('fee_invoices')
        .select('description, amount, due_date, payments:fee_payments(amount)')
        .eq('student_id', student.id)
      let totalDue = 0
      let nextDue: string | null = null
      for (const inv of (invoices || []) as Array<{ description: string; amount: number; due_date: string | null; payments?: Array<{ amount: number }> | null }>) {
        const paid = (inv.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0)
        const rem = Math.max(0, Number(inv.amount || 0) - paid)
        totalDue += rem
        if (rem > 0 && inv.due_date && (!nextDue || inv.due_date < nextDue)) {
          nextDue = inv.due_date
        }
      }
      return totalDue <= 0
        ? 'You have no outstanding fee balance. All invoices are paid in full!'
        : `Your outstanding fee balance is $${totalDue.toFixed(2)}${nextDue ? `, with the earliest due date on ${nextDue}` : ''}.`
    }

    if (q.includes('attend')) {
      if (role !== 'STUDENT') {
        const { count } = await supabase.from('attendance_reports').select('id', { count: 'exact', head: true }).in('status', ['AT_RISK', 'CRITICAL'])
        return `There are currently ${count ?? 0} at-risk attendance record(s) flagged in Predictive Early Warning.`
      }
      const { data: student } = await supabase.from('students').select('id').eq('user_id', user.id).maybeSingle()
      if (!student) return 'No student profile is linked to your account.'
      const { data: reports } = await supabase
        .from('attendance_reports')
        .select('percentage')
        .eq('student_id', student.id)
      const rows = (reports || []) as Array<{ percentage: number }>
      if (rows.length === 0) return 'No attendance reports are recorded for you yet.'
      const avg = rows.reduce((s, r) => s + Number(r.percentage || 0), 0) / rows.length
      return `Your average attendance across ${rows.length} course(s) is ${avg.toFixed(1)}%.`
    }

    if (q.includes('exam')) {
      const today = new Date().toISOString().slice(0, 10)
      const { data: exams } = await supabase
        .from('exam_sessions')
        .select('title, exam_date, time_start, room')
        .eq('status', 'SCHEDULED')
        .gte('exam_date', today)
        .order('exam_date', { ascending: true })
        .limit(1)
      const next = (exams || [])[0] as { title: string; exam_date: string; time_start: string; room: string } | undefined
      return next
        ? `Your next scheduled exam is "${next.title}" on ${next.exam_date} at ${next.time_start.slice(0, 5)} in Room ${next.room}.`
        : 'There are no upcoming scheduled exams on your calendar.'
    }

    if (q.includes('graduat') || q.includes('clear')) {
      const { data: grad } = await supabase
        .from('graduation_records')
        .select('status, earned_credits, required_credits')
        .limit(1)
        .maybeSingle()
      if (!grad) return 'No graduation clearance record is available yet.'
      return `Graduation status: ${grad.status} (${grad.earned_credits}/${grad.required_credits} credits).`
    }

    return `I'm scoped to your ${role} permissions. Try asking about your GPA, fee balance, attendance, upcoming exams, or graduation status.`
  }

  const sendQuestion = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || busy) return
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, sender: 'user', text: trimmed }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setBusy(true)
    try {
      const reply = await answerQuery(trimmed)
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, sender: 'assistant', text: reply }])
    } catch {
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, sender: 'assistant', text: 'Sorry, I could not query that record right now.' }])
    }
    setBusy(false)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void sendQuestion(input)
  }

  return (
    <div className="fixed bottom-20 right-4 z-50 lg:bottom-6 lg:right-6 print:hidden">
      {open ? (
        <div className="flex h-[440px] w-[340px] flex-col overflow-hidden rounded-2xl border border-[#e1e8e3] bg-white shadow-2xl sm:w-[370px] dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center justify-between bg-[#12392e] px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#d8b74c]" />
              <span className="text-sm font-semibold">KïTH Smart Assistant</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="rounded-lg p-1 text-white/75 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                  msg.sender === 'user'
                    ? 'ml-auto bg-[#17634e] text-white'
                    : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
                }`}
              >
                {msg.text}
              </div>
            ))}
            {busy && <p className="text-xs text-slate-400">Checking your permitted records…</p>}
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-slate-100 px-3 py-2 dark:border-slate-800">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void sendQuestion(prompt)}
                className="rounded-full bg-[#e8f1ec] px-2.5 py-1 text-[11px] font-medium text-[#17634e] hover:bg-[#d7e8df] dark:bg-emerald-950/60 dark:text-emerald-300"
              >
                {prompt}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-[#e1e8e3] p-2.5 dark:border-slate-800">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about GPA, fees, exams…"
              className="h-9 text-xs"
            />
            <Button type="submit" size="sm" disabled={busy || !input.trim()} className="h-9 bg-[#17634e] px-3 text-white hover:bg-[#124d3d]">
              <Send className="h-3.5 w-3.5" />
            </Button>
          </form>
        </div>
      ) : (
        <Button
          type="button"
          onClick={() => setOpen(true)}
          className="h-11 gap-2 rounded-full bg-[#12392e] px-4 text-white shadow-lg hover:bg-[#17634e]"
        >
          <Bot className="h-4 w-4 text-[#d8b74c]" />
          <span className="text-xs font-semibold">Ask KïTH</span>
        </Button>
      )}
    </div>
  )
}
