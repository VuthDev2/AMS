import { NextRequest } from 'next/server'
import { asciiCompare, getSql, serveSnapshotCollection } from '@/lib/integration/doc03'

export async function GET(req: NextRequest) {
  return serveSnapshotCollection(req, {
    operationId: 'listEnrollments',
    requiredScope: 'ams.enrollments.read',
    loadAllItems: async () => {
      const sql = getSql()
      const rows = (await sql`
        select
          e.external_id,
          s.external_id as student_external_id,
          c.external_id as offering_external_id,
          e.status,
          e.revision,
          e.updated_at
        from public.class_enrollments e
        join public.students s on s.id = e.student_id
        join public.classes c on c.id = e.class_id
        where e.external_id is not null
          and s.external_id is not null
          and c.external_id is not null
      `) as Array<{
        external_id: string
        student_external_id: string
        offering_external_id: string
        status: string
        revision: number
        updated_at: string
      }>

      return rows
        .map((r) => ({
          enrollmentId: r.external_id,
          studentId: r.student_external_id,
          offeringId: r.offering_external_id,
          status: r.status,
          revision: Number(r.revision),
          updatedAt: new Date(r.updated_at).toISOString(),
        }))
        .sort((a, b) => asciiCompare(a.enrollmentId, b.enrollmentId))
    },
  })
}
