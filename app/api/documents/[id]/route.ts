import { GetObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { NextResponse, type NextRequest } from 'next/server'
import { auth } from '@/lib/auth/server'
import { createClient } from '@/lib/neon/server'
import { getStorageClient, leaveDocumentsBucket } from '@/lib/storage/s3'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { data: session, error: sessionError } = await auth.getSession()
  if (sessionError) {
    console.error('Unable to verify the leave-document viewing session.', sessionError)
    return NextResponse.json({ error: 'Unable to verify your session.' }, { status: 503 })
  }
  if (!session?.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  const { id } = await params
  const database = await createClient()
  const { data: document, error: documentError } = await database
    .from('leave_attachments')
    .select('object_key, file_type')
    .eq('id', id)
    .maybeSingle()

  if (documentError) {
    console.error('Unable to load leave document metadata.', documentError)
    return NextResponse.json({ error: 'Unable to load the document.' }, { status: 500 })
  }
  if (!document) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  }

  try {
    const url = await getSignedUrl(
      getStorageClient(),
      new GetObjectCommand({
        Bucket: leaveDocumentsBucket,
        Key: document.object_key,
        ResponseContentDisposition: 'inline',
        ResponseContentType: document.file_type,
      }),
      { expiresIn: 300 },
    )
    return NextResponse.redirect(url)
  } catch (error) {
    console.error('Unable to create a signed leave document URL.', error)
    return NextResponse.json({ error: 'Unable to open the document right now.' }, { status: 502 })
  }
}
