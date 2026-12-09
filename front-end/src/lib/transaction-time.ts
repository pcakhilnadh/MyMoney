/** A wall-clock time in 12-hour form, as the time picker edits it. */
export interface ClockTime {
  hour: number // 1–12
  minute: number // 0–59
  period: 'AM' | 'PM'
}

const pad = (n: number) => String(n).padStart(2, '0')

export const localDateKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

export function clockFromDate(date: Date): ClockTime {
  const hours = date.getHours()
  return { hour: hours % 12 || 12, minute: date.getMinutes(), period: hours < 12 ? 'AM' : 'PM' }
}

export function hours24(time: ClockTime): number {
  return (time.hour % 12) + (time.period === 'PM' ? 12 : 0)
}

export function formatClock(time: ClockTime): string {
  return `${time.hour}:${pad(time.minute)} ${time.period}`
}

/**
 * The stored timestamp for a local date and time. A time the user edited keeps seconds at 0;
 * an untouched time (`edited` false) uses the current clock, seconds included.
 */
export function toTransactionTimestamp(
  date: string,
  time: ClockTime,
  edited: boolean,
  now: Date = new Date(),
): string {
  const [year, month, day] = date.split('-').map(Number)
  const result = edited
    ? new Date(year, month - 1, day, hours24(time), time.minute, 0, 0)
    : new Date(
        year,
        month - 1,
        day,
        now.getHours(),
        now.getMinutes(),
        now.getSeconds(),
        now.getMilliseconds(),
      )
  return result.toISOString()
}

/** Local date (YYYY-MM-DD) and time of a stored transaction timestamp. */
export function splitTransactionTimestamp(iso: string): { date: string; time: ClockTime } | null {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return null
  return { date: localDateKey(parsed), time: clockFromDate(parsed) }
}

/** Newest first by the full timestamp; ties fall back to when the row was created. */
export function compareNewestFirst(
  a: { transaction_date: string; created_at: string },
  b: { transaction_date: string; created_at: string },
): number {
  return (
    Date.parse(b.transaction_date) - Date.parse(a.transaction_date) ||
    b.created_at.localeCompare(a.created_at)
  )
}

/** The local calendar day (YYYY-MM-DD) a stored UTC timestamp falls on. */
export function txDay(iso: string): string {
  const parsed = new Date(iso)
  return Number.isNaN(parsed.getTime()) ? iso.slice(0, 10) : localDateKey(parsed)
}

/** The UTC timestamp of local midnight on a YYYY-MM-DD day, for date-index range bounds. */
export function localDayStart(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date).toISOString()
}
