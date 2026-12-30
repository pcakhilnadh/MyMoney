import { monthEnd } from '@/lib/budget-periods'
import { shiftMonth } from '@/lib/months'

export type ReportPeriod = 'year' | 'month' | 'quarter' | 'custom'

export interface ReportRange {
  start: string
  end: string
}

const DAY_MS = 86_400_000

/** The days (YYYY-MM-DD, both included) a report covers. Nothing after today is counted. */
export function reportRange(
  period: ReportPeriod,
  today: string,
  year: number,
  custom: ReportRange,
): ReportRange {
  const month = today.slice(0, 7)
  if (period === 'month') return { start: `${month}-01`, end: today }
  if (period === 'quarter') return { start: `${shiftMonth(month, -2)}-01`, end: today }
  if (period === 'custom') return custom
  const last = `${year}-12-31`
  return { start: `${year}-01-01`, end: last < today ? last : today }
}

/** Why these dates can't be reported on, or null when they can. */
export function rangeError({ start, end }: ReportRange, today: string): string | null {
  if (!start || !end) return 'Choose both dates.'
  if (start > end) return 'Choose a From date that is before the To date.'
  if (end > today) return 'The To date can’t be after today.'
  const days = (Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / DAY_MS
  if (days >= 366) return 'Choose a period of up to one year.'
  return null
}

/** Starting dates for "Choose dates": the last full month. */
export function defaultCustomRange(today: string): ReportRange {
  const month = shiftMonth(today.slice(0, 7), -1)
  return { start: `${month}-01`, end: monthEnd(month) }
}

export const formatDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
