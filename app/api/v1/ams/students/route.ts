import { NextRequest } from 'next/server'
import { asciiCompare, getSql, serveSnapshotCollection } from '@/lib/integration/doc03'

export async function GET(req: NextRequest) {
  return serveSnapshotCollection(req, {
    operationId: 'listStudents',
    requiredScope: 'ams.students.read',
    loadAllItems: async () => {
      const sql = getSql()
      const rows = (await sql`
        select
          s.external_id,
          u.full_name,
          u.email,
          s.program,
          s.status,
          s.status_effective_date,
          s.revision,
          s.updated_at
        from public.students s
        join public.users u on u.id = s.user_id
        where s.external_id is not null
      `) as Array<{
        external_id: string
        full_name: string
        email: string | null
        program: string | null
        status: string
        status_effective_date: string | null
        revision: number
        updated_at: string
      }>

      return rows
        .map((r) => ({
          studentId: r.external_id,
          fullName: r.full_name,
          email: r.email || null,
          program: r.program || null,
          status: r.status,
          effectiveDate: r.status_effective_date
            ? new Date(r.status_effective_date).toISOString().slice(0, 10)
            : null,
          revision: Number(r.revision),
          updatedAt: new Date(r.updated_at).toISOString(),
        }))
        .sort((a, b) => asciiCompare(a.studentId, b.studentId))
    },
  })
}
