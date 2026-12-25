export const CAMPUS_TIMEZONE = 'Asia/Phnom_Penh'
export const EXPORT_ROW_LIMIT = 5000 // POL-AMS-11

export function formatCampusDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-GB', {
    timeZone: CAMPUS_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export interface AttendanceCounts {
  present: number
  late: number
  absent: number
  excused: number
}

/**
 * Canonical PUB03 attendance calculation (POL-AMS-05 to POL-AMS-08):
 * - EXCUSED is excluded from the denominator.
 * - attendanceRate = (PRESENT + LATE) / (PRESENT + LATE + ABSENT) * 100
 * - absenceRate    = ABSENT / (PRESENT + LATE + ABSENT) * 100
 * - highAbsenceFlag when counted >= minSessions && absenceRate >= threshold (default 20.00%, min 5 sessions).
 */
export function computeAttendanceMetrics(
  counts: AttendanceCounts,
  options: { minSessions?: number; absenceThresholdPct?: number } = {},
) {
  const minSessions = options.minSessions ?? 5
  const absenceThresholdPct = options.absenceThresholdPct ?? 20
  const denominator = counts.present + counts.late + counts.absent
  const attendanceRate = denominator > 0 ? Number((((counts.present + counts.late) / denominator) * 100).toFixed(2)) : 0
  const absenceRate = denominator > 0 ? Number(((counts.absent / denominator) * 100).toFixed(2)) : 0
  const highAbsenceFlag = denominator >= minSessions && absenceRate >= absenceThresholdPct

  return {
    countedSessions: denominator,
    attendanceRate,
    absenceRate,
    highAbsenceFlag,
  }
}
