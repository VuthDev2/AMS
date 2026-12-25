'use client'

import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { ExternalLink, FileCheck2, FileWarning, Search } from 'lucide-react'
import { createClient } from '@/lib/neon/client'
import { Card } from '@/components/ui/card'
import { LocalizedText } from '@/components/providers/app-preferences'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Label } from '@/components/ui/label'

interface LeaveDocument {
  id: string
  file_type: string
  file_size: number
  uploaded_at: string
  leave_requests?: {
    leave_type?: string
    status?: string
    reason?: string
    students?: {
      student_id_number?: string
      users?: {
        full_name?: string
      } | null
    } | null
  } | null
}

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<LeaveDocument[]>([])
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadDocuments = async () => {
      const supabase = createClient()
      const { data, error: queryError } = await supabase
        .from('leave_attachments')
        .select(`
          id,
          file_type,
          file_size,
          uploaded_at,
          leave_requests(
            leave_type,
            status,
            reason,
            students(student_id_number, users(full_name))
          )
        `)
        .order('uploaded_at', { ascending: false })

      if (queryError) {
        setError(queryError.message)
        setLoading(false)
        return
      }

      setDocuments((data as LeaveDocument[]) ?? [])
      setLoading(false)
    }

    loadDocuments()
  }, [])

  const filteredDocuments = documents.filter((document) => {
    const student = document.leave_requests?.students?.users?.full_name ?? ''
    const studentNumber = document.leave_requests?.students?.student_id_number ?? ''
    const leaveType = document.leave_requests?.leave_type ?? ''
    return `${student} ${studentNumber} ${leaveType}`.toLowerCase().includes(filter.toLowerCase())
  })

  const formatSize = (bytes: number) => {
    if (!bytes) return 'N/A'
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  if (loading) {
    return (
      <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
        <div className="space-y-4">
          {[1, 2, 3].map((item) => (
            <div key={item} className="h-20 rounded-lg bg-gray-200 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="w-full px-4 py-5 sm:px-6 lg:px-8">
      <PageHeader title={<LocalizedText>Document Management</LocalizedText>} description="Verify medical certificates and supporting documents for leave requests." />

      {error && (
        <Alert variant="destructive" className="mb-6 border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertDescription>Could not load documents: {error}</AlertDescription>
        </Alert>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:mb-6 sm:gap-4 md:grid-cols-3">
        <Card className="rounded-lg border border-gray-200 p-4 sm:p-5">
          <FileCheck2 className="mb-2 h-5 w-5 text-green-700 sm:mb-3 sm:h-6 sm:w-6" />
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-600 sm:text-sm">Uploaded Documents</p>
          <p className="mt-1.5 text-2xl font-bold text-gray-900 sm:mt-2">{documents.length}</p>
        </Card>
        <Card className="rounded-lg border border-gray-200 p-4 sm:p-5">
          <FileWarning className="mb-2 h-5 w-5 text-amber-600 sm:mb-3 sm:h-6 sm:w-6" />
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-600 sm:text-sm">Pending Verification</p>
          <p className="mt-1.5 text-2xl font-bold text-gray-900 sm:mt-2">
            {documents.filter((document) => document.leave_requests?.status === 'PENDING').length}
          </p>
        </Card>
      </div>

      <Card className="p-4 border border-gray-200 rounded-lg mb-6">
        <Label className="flex items-center gap-3">
          <Search className="h-5 w-5 text-gray-400" />
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="w-full outline-none text-sm"
            placeholder="Filter by student, ID, or leave type"
          />
        </Label>
      </Card>

      <Card className="border border-gray-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="w-full">
            <TableHeader className="bg-gray-50 border-b border-gray-200">
              <TableRow>
                <TableHead className="px-3 py-3 text-left text-sm font-semibold text-gray-900 sm:px-5">Student</TableHead>
                <TableHead className="px-3 py-3 text-left text-sm font-semibold text-gray-900 sm:px-5">Leave</TableHead>
                <TableHead className="px-3 py-3 text-left text-sm font-semibold text-gray-900 sm:px-5">Document</TableHead>
                <TableHead className="px-3 py-3 text-left text-sm font-semibold text-gray-900 sm:px-5">Uploaded</TableHead>
                <TableHead className="px-3 py-3 text-left text-sm font-semibold text-gray-900 sm:px-5">Open</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredDocuments.map((document) => (
                <TableRow key={document.id} className="border-b border-gray-100">
                  <TableCell className="px-5 py-4">
                    <p className="font-medium text-gray-900">{document.leave_requests?.students?.users?.full_name ?? 'Unknown Student'}</p>
                    <p className="text-xs text-gray-500">{document.leave_requests?.students?.student_id_number ?? 'N/A'}</p>
                  </TableCell>
                  <TableCell className="px-5 py-4">
                    <p className="text-sm font-medium text-gray-900">{document.leave_requests?.leave_type ?? 'N/A'}</p>
                    <p className="text-xs text-gray-500">{document.leave_requests?.status ?? 'N/A'}</p>
                  </TableCell>
                  <TableCell className="px-5 py-4 text-sm text-gray-700">{document.file_type || 'File'} - {formatSize(document.file_size)}</TableCell>
                  <TableCell className="px-5 py-4 text-sm text-gray-700">
                    {document.uploaded_at ? new Date(document.uploaded_at).toLocaleDateString() : 'N/A'}
                  </TableCell>
                  <TableCell className="px-5 py-4">
                    <a href={`/api/documents/${document.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center text-sm font-semibold text-green-700 hover:text-green-900">
                      View
                      <ExternalLink className="h-4 w-4 ml-1" />
                    </a>
                  </TableCell>
                </TableRow>
              ))}
              {filteredDocuments.length === 0 && (
                <TableRow>
                  <TableCell className="px-5 py-10 text-center text-gray-500" colSpan={5}>No documents found.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  )
}
