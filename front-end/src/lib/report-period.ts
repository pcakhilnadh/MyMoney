import { shiftMonth } from '@/lib/months'

export type ReportPeriod = 'year' | 'month' | 'quarter'

export interface ReportRange {
  start: string
  end: string
}

/** The days (YYYY-MM-DD, both included) a report covers. Nothing after today is counted. */
export function reportRange(period: ReportPeriod, today: string, year: number): ReportRange {
  const month = today.slice(0, 7)
  if (period === 'month') return { start: `${month}-01`, end: today }
  if (period === 'quarter') return { start: `${shiftMonth(month, -2)}-01`, end: today }
  const last = `${year}-12-31`
  return { start: `${year}-01-01`, end: last < today ? last : today }
}

export const formatDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
