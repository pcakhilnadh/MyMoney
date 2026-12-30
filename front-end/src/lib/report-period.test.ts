import { describe, expect, it } from 'vitest'
import { defaultCustomRange, rangeError, reportRange } from './report-period'

const today = '2026-01-15'
const none = { start: '', end: '' }

describe('reportRange', () => {
  it('stops at today in the current year and at year end in past years', () => {
    expect(reportRange('year', today, 2026, none)).toEqual({ start: '2026-01-01', end: today })
    expect(reportRange('year', today, 2025, none)).toEqual({
      start: '2025-01-01',
      end: '2025-12-31',
    })
  })

  it('covers this month, and this month with the two before it', () => {
    expect(reportRange('month', today, 2026, none).start).toBe('2026-01-01')
    expect(reportRange('quarter', today, 2026, none)).toEqual({ start: '2025-11-01', end: today })
  })

  it('suggests the last full month for chosen dates', () => {
    expect(defaultCustomRange('2026-03-15')).toEqual({ start: '2026-02-01', end: '2026-02-28' })
  })
})

describe('rangeError', () => {
  it('accepts up to one year', () => {
    expect(rangeError({ start: '2025-01-15', end: '2026-01-15' }, today)).toBeNull()
    expect(rangeError({ start: '2025-01-14', end: '2026-01-15' }, today)).toContain('one year')
  })

  it('explains missing, reversed and future dates', () => {
    expect(rangeError(none, today)).toContain('both dates')
    expect(rangeError({ start: '2026-01-10', end: '2026-01-02' }, today)).toContain('before')
    expect(rangeError({ start: '2026-01-10', end: '2026-01-16' }, today)).toContain('today')
  })
})
