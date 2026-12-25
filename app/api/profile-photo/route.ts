import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { NextResponse, type NextRequest } from 'next/server'
import { auth } from '@/lib/auth/server'
import { createClient } from '@/lib/neon/server'
import { getStorageClient, leaveDocumentsBucket, profilePhotoPrefix } from '@/lib/storage/s3'
import { rateLimit } from '@/lib/rate-limit'

const allowedTypes = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
])
const maxFileSize = 5 * 1024 * 1024

function hasValidImageMagic(buffer: Buffer, type: string): boolean {
  if (buffer.length < 12) return false
  if (type === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  }
  if (type === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
  }
  if (type === 'image/webp') {
    return (
      buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
      buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
    )
  }
  return false
}

function keyBelongsToUser(key: string, userId: string) {
  return key.startsWith(`${profilePhotoPrefix}/${userId}/`)
}

/** Returns a short-lived signed URL for the signed-in user's own profile photo. */
export async function GET(request: NextRequest) {
  const { data: session, error: sessionError } = await auth.getSession()
  if (sessionError) {
    console.error('Unable to verify the profile photo session.', sessionError)
    return NextResponse.json({ error: 'Unable to verify your session.' }, { status: 503 })
  }
  if (!session?.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  const key = request.nextUrl.searchParams.get('key')
  if (!key || !keyBelongsToUser(key, session.user.id)) {
    return NextResponse.json({ error: 'Photo not found.' }, { status: 404 })
  }

  const database = await createClient()
  const { data: profile, error: profileError } = await database
    .from('users')
    .select('photo_key')
    .eq('id', session.user.id)
    .maybeSingle()

  if (profileError) {
    console.error('Unable to load the profile photo record.', profileError)
    return NextResponse.json({ error: 'Unable to load your photo.' }, { status: 500 })
  }
  if (!profile?.photo_key || profile.photo_key !== key) {
    return NextResponse.json({ error: 'Photo not found.' }, { status: 404 })
  }

  try {
    const url = await getSignedUrl(
      getStorageClient(),
      new GetObjectCommand({
        Bucket: leaveDocumentsBucket,
        Key: key,
      }),
      { expiresIn: 300 },
    )
    return NextResponse.redirect(url)
  } catch (error) {
    console.error('Unable to create a signed profile photo URL.', error)
    return NextResponse.json({ error: 'Unable to open your photo right now.' }, { status: 502 })
  }
}

export async function POST(request: NextRequest) {
  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > maxFileSize + 64 * 1024) {
    return NextResponse.json({ error: 'Photos must be 5 MB or smaller.' }, { status: 413 })
  }

  const { data: session, error: sessionError } = await auth.getSession()
  if (sessionError) {
    console.error('Unable to verify the profile photo upload session.', sessionError)
    return NextResponse.json({ error: 'Unable to verify your session.' }, { status: 503 })
  }
  if (!session?.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  const rl = rateLimit(`profile-photo:${session.user.id}`, 10, 60_000)
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many uploads. Please try again later.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
    )
  }

  const formData = await request.formData()
  const file = formData.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'A photo file is required.' }, { status: 400 })
  }
  if (file.size === 0 || file.size > maxFileSize) {
    return NextResponse.json({ error: 'Photos must be between 1 byte and 5 MB.' }, { status: 413 })
  }

  const extension = allowedTypes.get(file.type)
  if (!extension) {
    return NextResponse.json({ error: 'Only JPEG, PNG, or WebP photos are allowed.' }, { status: 415 })
  }

  const fileBuffer = Buffer.from(await file.arrayBuffer())
  if (!hasValidImageMagic(fileBuffer, file.type)) {
    return NextResponse.json({ error: 'The uploaded file is not a valid image.' }, { status: 415 })
  }

  const database = await createClient()
  const { data: profile, error: profileError } = await database
    .from('users')
    .select('photo_key')
    .eq('id', session.user.id)
    .maybeSingle()

  if (profileError) {
    console.error('Unable to load the profile before a photo upload.', profileError)
    return NextResponse.json({ error: 'Unable to verify your profile.' }, { status: 500 })
  }

  const key = `${profilePhotoPrefix}/${session.user.id}/${crypto.randomUUID()}.${extension}`
  let storage: ReturnType<typeof getStorageClient>

  try {
    storage = getStorageClient()
    await storage.send(new PutObjectCommand({
      Bucket: leaveDocumentsBucket,
      Key: key,
      Body: fileBuffer,
      ContentType: file.type,
    }))
  } catch (error) {
    console.error('Neon Object Storage profile photo upload failed.', error)
    return NextResponse.json({ error: 'Photo upload failed. Please try again.' }, { status: 502 })
  }

  const { error: updateError } = await database
    .from('users')
    .update({ photo_key: key })
    .eq('id', session.user.id)

  if (updateError) {
    try {
      await storage.send(new DeleteObjectCommand({ Bucket: leaveDocumentsBucket, Key: key }))
    } catch (cleanupError) {
      console.error('Failed to remove an unreferenced profile photo.', cleanupError)
    }
    console.error('Unable to save the profile photo key.', updateError)
    return NextResponse.json({ error: 'Photo uploaded, but your profile could not be updated.' }, { status: 500 })
  }

  const previousKey = profile?.photo_key
  if (previousKey && keyBelongsToUser(previousKey, session.user.id) && previousKey !== key) {
    try {
      await storage.send(new DeleteObjectCommand({ Bucket: leaveDocumentsBucket, Key: previousKey }))
    } catch (cleanupError) {
      console.error('Failed to remove the previous profile photo.', cleanupError)
    }
  }

  return NextResponse.json({ key }, { status: 201 })
}

export async function DELETE() {
  const { data: session, error: sessionError } = await auth.getSession()
  if (sessionError) {
    console.error('Unable to verify the profile photo removal session.', sessionError)
    return NextResponse.json({ error: 'Unable to verify your session.' }, { status: 503 })
  }
  if (!session?.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  const database = await createClient()
  const { data: profile, error: profileError } = await database
    .from('users')
    .select('photo_key')
    .eq('id', session.user.id)
    .maybeSingle()

  if (profileError) {
    console.error('Unable to load the profile before a photo removal.', profileError)
    return NextResponse.json({ error: 'Unable to verify your profile.' }, { status: 500 })
  }

  const { error: updateError } = await database
    .from('users')
    .update({ photo_key: null })
    .eq('id', session.user.id)

  if (updateError) {
    console.error('Unable to clear the profile photo key.', updateError)
    return NextResponse.json({ error: 'Photo could not be removed.' }, { status: 500 })
  }

  const previousKey = profile?.photo_key
  if (previousKey && keyBelongsToUser(previousKey, session.user.id)) {
    try {
      await getStorageClient().send(new DeleteObjectCommand({ Bucket: leaveDocumentsBucket, Key: previousKey }))
    } catch (cleanupError) {
      console.error('Failed to remove the stored profile photo.', cleanupError)
    }
  }

  return NextResponse.json({ success: true })
}
