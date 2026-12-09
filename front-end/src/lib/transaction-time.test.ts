import { describe, expect, it } from 'vitest'
import {
  clockFromDate,
  compareNewestFirst,
  formatClock,
  localDayStart,
  splitTransactionTimestamp,
  toTransactionTimestamp,
  txDay,
} from './transaction-time'

describe('transaction time', () => {
  it('converts between 24h and 12h clock times', () => {
    expect(clockFromDate(new Date(2026, 0, 1, 0, 5))).toEqual({ hour: 12, minute: 5, period: 'AM' })
    expect(clockFromDate(new Date(2026, 0, 1, 12, 0))).toEqual({ hour: 12, minute: 0, period: 'PM' })
    expect(formatClock({ hour: 9, minute: 7, period: 'PM' })).toBe('9:07 PM')
  })

  it('keeps 0 seconds for an edited time', () => {
    const iso = toTransactionTimestamp('2026-03-04', { hour: 12, minute: 30, period: 'AM' }, true)
    const d = new Date(iso)
    expect([d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual([4, 0, 30, 0])
  })

  it('uses the current clock, seconds included, when the time was not edited', () => {
    const now = new Date(2026, 5, 1, 15, 42, 17)
    const iso = toTransactionTimestamp('2026-03-04', clockFromDate(now), false, now)
    const d = new Date(iso)
    expect([d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]).toEqual([
      2, 4, 15, 42, 17,
    ])
  })

  it('round-trips a stored timestamp to the local date and time', () => {
    const iso = toTransactionTimestamp('2026-12-09', { hour: 1, minute: 15, period: 'AM' }, true)
    expect(splitTransactionTimestamp(iso)).toEqual({
      date: '2026-12-09',
      time: { hour: 1, minute: 15, period: 'AM' },
    })
    expect(splitTransactionTimestamp('nope')).toBeNull()
  })

  it('sorts newest first by the full timestamp', () => {
    const rows = [
      { id: 'a', transaction_date: '2026-12-09T03:00:00.000Z', created_at: '2026-12-09T10:00:00Z' },
      { id: 'b', transaction_date: '2026-12-09T09:00:00.000Z', created_at: '2026-12-09T01:00:00Z' },
      { id: 'c', transaction_date: '2026-12-08T23:00:00+00:00', created_at: '2026-12-09T11:00:00Z' },
    ]
    expect(rows.sort(compareNewestFirst).map((r) => r.id)).toEqual(['b', 'a', 'c'])
  })

  it('reads the day in local time (India: 1:30 AM is still the same day)', () => {
    // Node re-reads TZ when it changes, so the zone can be switched for this test only.
    const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } })
      .process.env
    const previous = env.TZ
    env.TZ = 'Asia/Kolkata'
    try {
      expect(txDay('2026-12-08T20:00:00Z')).toBe('2026-12-09')
      expect(txDay('2026-12-08T18:29:59Z')).toBe('2026-12-08')
      expect(localDayStart('2026-12-09')).toBe('2026-12-08T18:30:00.000Z')
      const iso = toTransactionTimestamp('2026-12-01', { hour: 1, minute: 30, period: 'AM' }, true)
      expect(iso).toBe('2026-11-30T20:00:00.000Z')
      expect(txDay(iso).slice(0, 7)).toBe('2026-12')
    } finally {
      env.TZ = previous
    }
  })
})
