import { NextRequest } from 'next/server'
import { asciiCompare, getSql, serveSnapshotCollection } from '@/lib/integration/doc03'

function toUtcIso(dateStr: string, timeStr: string) {
  // Campus timezone is Asia/Phnom_Penh (UTC+07:00, no DST).
  const d = new Date(dateStr).toISOString().slice(0, 10)
  const t = timeStr.slice(0, 8)
  return new Date(`${d}T${t}+07:00`).toISOString()
}

export async function GET(req: NextRequest) {
  return serveSnapshotCollection(req, {
    operationId: 'listClassSessions',
    requiredScope: 'ams.sessions.read',
    loadAllItems: async () => {
      const sql = getSql()
      const rows = (await sql`
        select
          cs.external_id,
          c.external_id as offering_external_id,
          cs.schedule_date,
          cs.time_start,
          cs.time_end,
          cs.room_id,
          cs.room,
          cs.session_status,
          cs.revision,
          cs.updated_at
        from public.class_schedule cs
        join public.classes c on c.id = cs.class_id
        where cs.external_id is not null
          and c.external_id is not null
      `) as Array<{
        external_id: string
        offering_external_id: string
        schedule_date: string
        time_start: string
        time_end: string
        room_id: string | null
        room: string | null
        session_status: string
        revision: number
        updated_at: string
      }>

      return rows
        .map((r) => {
          const hasRoom = Boolean(r.room && r.room.trim().length > 0)
          return {
            sessionId: r.external_id,
            offeringId: r.offering_external_id,
            startAt: toUtcIso(r.schedule_date, r.time_start),
            endAt: toUtcIso(r.schedule_date, r.time_end),
            roomId: hasRoom ? (r.room_id || `rom_${r.room!.toLowerCase().replace(/[^a-z0-9]+/g, '')}`) : null,
            roomLabel: hasRoom ? r.room!.trim() : null,
            status: r.session_status,
            revision: Number(r.revision),
            updatedAt: new Date(r.updated_at).toISOString(),
          }
        })
        .sort((a, b) => asciiCompare(a.sessionId, b.sessionId))
    },
  })
}
