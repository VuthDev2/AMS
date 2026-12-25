import { NextRequest } from 'next/server'
import { asciiCompare, getSql, serveSnapshotCollection } from '@/lib/integration/doc03'

export async function GET(req: NextRequest) {
  return serveSnapshotCollection(req, {
    operationId: 'listCourseOfferings',
    requiredScope: 'ams.offerings.read',
    loadAllItems: async () => {
      const sql = getSql()
      const offerings = (await sql`
        select
          id,
          external_id,
          course_code,
          course_name,
          semester,
          offering_status,
          revision,
          updated_at
        from public.classes
        where external_id is not null
      `) as Array<{
        id: string
        external_id: string
        course_code: string
        course_name: string
        semester: string
        offering_status: string
        revision: number
        updated_at: string
      }>

      const components = (await sql`
        select
          external_id,
          class_id,
          name,
          maximum_score,
          is_active
        from public.assessment_components
      `) as Array<{
        external_id: string
        class_id: string
        name: string
        maximum_score: string | number
        is_active: boolean
      }>

      const byClass = new Map<string, Array<{
        componentId: string
        name: string
        maximumScore: string
        status: 'ACTIVE' | 'INACTIVE'
      }>>()

      for (const cmp of components) {
        const list = byClass.get(cmp.class_id) ?? []
        list.push({
          componentId: cmp.external_id,
          name: cmp.name,
          maximumScore: Number(cmp.maximum_score).toFixed(2),
          status: cmp.is_active ? 'ACTIVE' : 'INACTIVE',
        })
        byClass.set(cmp.class_id, list)
      }

      return offerings
        .map((o) => ({
          offeringId: o.external_id,
          courseCode: o.course_code,
          courseTitle: o.course_name,
          termCode: o.semester,
          status: o.offering_status,
          components: (byClass.get(o.id) ?? []).sort((a, b) => asciiCompare(a.componentId, b.componentId)),
          revision: Number(o.revision),
          updatedAt: new Date(o.updated_at).toISOString(),
        }))
        .sort((a, b) => asciiCompare(a.offeringId, b.offeringId))
    },
  })
}
