import { createClient } from '@/lib/neon/server'

export async function getUserRole() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return null

  const { data: userData } = await supabase
    .from('users')
    .select('role, id')
    .eq('id', user.id)
    .single()

  return userData
}

export async function getStudentInfo() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return null

  const { data: student } = await supabase
    .from('students')
    .select('*, user_id')
    .eq('user_id', user.id)
    .single()

  return student
}

export async function getLecturerInfo() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return null

  const { data: lecturer } = await supabase
    .from('lecturers')
    .select('*')
    .eq('user_id', user.id)
    .single()

  return lecturer
}

export async function requireRole(requiredRoles: string[]) {
  const userInfo = await getUserRole()

  if (!userInfo || !requiredRoles.includes(userInfo.role)) {
    throw new Error('Unauthorized: insufficient permissions')
  }

  return userInfo
}
