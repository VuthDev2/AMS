import { NextRequest } from 'next/server'
import { asciiCompare, getSql, serveSnapshotCollection } from '@/lib/integration/doc03'

export async function GET(req: NextRequest) {
  return serveSnapshotCollection(req, {
    operationId: 'listTeachingAssignments',
    requiredScope: 'ams.teaching_assignments.read',
    loadAllItems: async () => {
      const sql = getSql()
      const rows = (await sql`
        select
          ta.external_id,
          c.external_id as offering_external_id,
          ta.hrms_employee_id,
          ta.teaching_role,
          ta.status,
          ta.revision,
          ta.updated_at
        from public.teaching_assignments ta
        join public.classes c on c.id = ta.class_id
        where c.external_id is not null
      `) as Array<{
        external_id: string
        offering_external_id: string
        hrms_employee_id: string
        teaching_role: string
        status: string
        revision: number
        updated_at: string
      }>

      return rows
        .map((r) => ({
          assignmentId: r.external_id,
          offeringId: r.offering_external_id,
          employeeId: r.hrms_employee_id,
          teachingRole: r.teaching_role,
          status: r.status,
          revision: Number(r.revision),
          updatedAt: new Date(r.updated_at).toISOString(),
        }))
        .sort((a, b) => asciiCompare(a.assignmentId, b.assignmentId))
    },
  })
}
