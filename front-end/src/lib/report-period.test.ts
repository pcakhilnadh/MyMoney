import { describe, expect, it } from 'vitest'
import { reportRange } from './report-period'

const today = '2026-01-15'

describe('reportRange', () => {
  it('stops at today in the current year and at year end in past years', () => {
    expect(reportRange('year', today, 2026)).toEqual({ start: '2026-01-01', end: today })
    expect(reportRange('year', today, 2025)).toEqual({
      start: '2025-01-01',
      end: '2025-12-31',
    })
  })

  it('covers this month, and this month with the two before it', () => {
    expect(reportRange('month', today, 2026).start).toBe('2026-01-01')
    expect(reportRange('quarter', today, 2026)).toEqual({ start: '2025-11-01', end: today })
  })
})
