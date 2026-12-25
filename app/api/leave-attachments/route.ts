import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { NextResponse, type NextRequest } from 'next/server'
import { auth } from '@/lib/auth/server'
import { createClient } from '@/lib/neon/server'
import { getStorageClient, leaveDocumentsBucket } from '@/lib/storage/s3'

const allowedTypes = new Map([
  ['application/pdf', 'pdf'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
])
const maxFileSize = 5 * 1024 * 1024

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > maxFileSize + 64 * 1024) {
    return NextResponse.json({ error: 'Documents must be 5 MB or smaller.' }, { status: 413 })
  }

  const { data: session, error: sessionError } = await auth.getSession()
  if (sessionError) {
    console.error('Unable to verify the leave-document upload session.', sessionError)
    return NextResponse.json({ error: 'Unable to verify your session.' }, { status: 503 })
  }
  if (!session?.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  const formData = await request.formData()
  const leaveRequestId = formData.get('leaveRequestId')
  const file = formData.get('file')

  if (
    typeof leaveRequestId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(leaveRequestId) ||
    !(file instanceof File)
  ) {
    return NextResponse.json({ error: 'A leave request and document are required.' }, { status: 400 })
  }
  if (file.size === 0 || file.size > maxFileSize) {
    return NextResponse.json({ error: 'Documents must be between 1 byte and 5 MB.' }, { status: 413 })
  }

  const extension = allowedTypes.get(file.type)
  if (!extension) {
    return NextResponse.json({ error: 'Only PDF, JPEG, PNG, or WebP documents are allowed.' }, { status: 415 })
  }

  const database = await createClient()
  const { data: student, error: studentError } = await database
    .from('students')
    .select('id')
    .eq('user_id', session.user.id)
    .maybeSingle()

  if (studentError) {
    console.error('Unable to look up a student profile for document upload.', studentError)
    return NextResponse.json({ error: 'Unable to verify the student profile.' }, { status: 500 })
  }
  if (!student) {
    return NextResponse.json({ error: 'A student profile is required to upload a leave document.' }, { status: 403 })
  }

  const { data: leaveRequest, error: leaveError } = await database
    .from('leave_requests')
    .select('id')
    .eq('id', leaveRequestId)
    .eq('student_id', student.id)
    .maybeSingle()

  if (leaveError) {
    console.error('Unable to verify the leave request for document upload.', leaveError)
    return NextResponse.json({ error: 'Unable to verify the leave request.' }, { status: 500 })
  }
  if (!leaveRequest) {
    return NextResponse.json({ error: 'Leave request not found.' }, { status: 404 })
  }

  const objectKey = `${student.id}/${leaveRequest.id}/${crypto.randomUUID()}.${extension}`
  let storage: ReturnType<typeof getStorageClient>

  try {
    storage = getStorageClient()
    await storage.send(new PutObjectCommand({
      Bucket: leaveDocumentsBucket,
      Key: objectKey,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: file.type,
    }))
  } catch (error) {
    console.error('Neon Object Storage document upload failed.', error)
    return NextResponse.json({ error: 'Document upload failed. Please try again.' }, { status: 502 })
  }

  const { error: metadataError } = await database.from('leave_attachments').insert({
    leave_request_id: leaveRequest.id,
    object_key: objectKey,
    file_type: file.type,
    file_size: file.size,
  })

  if (metadataError) {
    try {
      await storage.send(new DeleteObjectCommand({
        Bucket: leaveDocumentsBucket,
        Key: objectKey,
      }))
    } catch (cleanupError) {
      console.error('Failed to remove an unreferenced leave document.', cleanupError)
    }

    return NextResponse.json({ error: 'Document uploaded, but its record could not be saved.' }, { status: 500 })
  }

  return NextResponse.json({ success: true }, { status: 201 })
}
