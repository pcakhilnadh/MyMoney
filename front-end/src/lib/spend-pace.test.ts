import { describe, expect, it } from 'vitest'
import type { Transaction } from '@/db/types'
import { computeSpendPace, paceCeiling, paceOn } from './spend-pace'

const tx = (amount: number, date: string, type = 'expense'): Transaction =>
  ({
    amount_minor: amount,
    transaction_date: `${date}T10:00:00.000Z`,
    transaction_type: type,
  }) as Transaction

const base = { month: '2026-11', daysInMonth: 30 }

describe('computeSpendPace', () => {
  it('builds a cumulative series and compares it to the ideal pace', () => {
    const txs = [tx(1000, '2026-11-01'), tx(500, '2026-11-03'), tx(200, '2026-11-03', 'refund')]
    const pace = computeSpendPace({ ...base, txs, dayOfMonth: 3, budget: 30000 })
    expect(pace.cumulative).toEqual([1000, 1000, 1300])
    expect(pace.spentToday).toBe(300)
    expect(pace.idealToday).toBe(3000)
    expect(pace.ahead).toBe(-1700)
  })

  it('projects the day the budget runs out at the current pace', () => {
    // 10000 over 5 days = 2000/day; 20000 budget -> 5 more days -> day 10
    const pace = computeSpendPace({
      ...base,
      txs: [tx(10000, '2026-11-02')],
      dayOfMonth: 5,
      budget: 20000,
    })
    expect(pace.limitDay).toBe(10)
    expect(pace.limitReached).toBe(false)
  })

  it('has no projected day when the budget lasts the month', () => {
    const pace = computeSpendPace({
      ...base,
      txs: [tx(100, '2026-11-02')],
      dayOfMonth: 5,
      budget: 20000,
    })
    expect(pace.limitDay).toBeNull()
  })

  it('reports the day the limit was already reached', () => {
    const pace = computeSpendPace({
      ...base,
      txs: [tx(25000, '2026-11-04')],
      dayOfMonth: 6,
      budget: 20000,
    })
    expect(pace.limitDay).toBe(4)
    expect(pace.limitReached).toBe(true)
  })

  it('works on day one', () => {
    const pace = computeSpendPace({
      ...base,
      txs: [tx(1500, '2026-11-01')],
      dayOfMonth: 1,
      budget: 30000,
    })
    expect(pace.cumulative).toEqual([1500])
    // 1500/day against a 30000 budget -> day 20
    expect(pace.limitDay).toBe(20)
  })

  it('has no pace comparison without a budget', () => {
    const pace = computeSpendPace({ ...base, txs: [], dayOfMonth: 2, budget: null })
    expect(pace.ahead).toBeNull()
    expect(pace.limitDay).toBeNull()
    expect(pace.cumulative).toEqual([0, 0])
  })
})

describe('paceOn', () => {
  const days = [2000, 2000, 9000, 9000, 21000]

  it('shows an earlier day as it stood then, without later spending', () => {
    const pace = paceOn(days, 3, 30, 20000)
    expect(pace).toMatchObject({ spent: 9000, spentToday: 7000, dailyRate: 3000, ahead: 7000 })
    // On day 3 the limit was still a projection: 11000 left at 3000 a day.
    expect(pace).toMatchObject({ limitDay: 7, limitReached: false })
    expect(paceOn(days, 5, 30, 20000)).toMatchObject({ limitDay: 5, limitReached: true })
  })

  it('works on the first day', () => {
    expect(paceOn(days, 1, 30, null)).toMatchObject({ spent: 2000, spentToday: 2000, ahead: null })
  })
})

describe('paceCeiling', () => {
  it('stays just above the budget while spending is under it', () => {
    expect(paceCeiling([1000, 5000], 10000)).toBe(10800)
  })

  it('rises with spending past the budget, so later days are not flattened', () => {
    const cumulative = [40000, 90000, 97000, 101000, 105100]
    const top = paceCeiling(cumulative, 90000)
    expect(cumulative.every((value) => value < top)).toBe(true)
  })

  it('covers a peak that refunds later brought down', () => {
    expect(paceCeiling([20000, 12000], 10000)).toBe(21600)
    expect(paceCeiling([20000, 12000], null)).toBe(25000)
  })

  it('is never zero', () => {
    expect(paceCeiling([0, 0], null)).toBe(1)
    expect(paceCeiling([-500], null)).toBe(1)
  })
})
