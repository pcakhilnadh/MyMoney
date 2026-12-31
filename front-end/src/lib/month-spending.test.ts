import { describe, expect, it } from 'vitest'
import type { Category, Transaction } from '@/db/types'
import { computeMonthSpending } from './month-spending'

const tx = (day: string, amount: number, category = 'f', type = 'expense') =>
  ({
    category_id: category,
    amount_minor: amount,
    transaction_date: `${day}T10:00:00.000Z`,
    transaction_type: type,
  }) as Transaction

const cats = [
  { id: 'f', name: 'Food' },
  { id: 't', name: 'Travel' },
] as Category[]
/** A Tuesday. */
const now = new Date(2026, 10, 10, 18)
const month = (txs: Transaction[], at = now) =>
  computeMonthSpending({ txs, cats, now: at, budget: 30000 })

describe('computeMonthSpending', () => {
  it('adds up the month and its categories, most first', () => {
    const { spent, categories } = month([
      tx('2026-11-03', 1000, 't'),
      tx('2026-11-04', 6000),
      tx('2026-11-04', 9000, 'f', 'income'),
      tx('2026-10-31', 5000),
    ])
    expect(spent).toBe(7000)
    expect(categories).toEqual([
      { name: 'Food', value: 6000 },
      { name: 'Travel', value: 1000 },
    ])
  })

  it('takes refunds off the total, today and their category', () => {
    const { spent, today, categories } = month([
      tx('2026-11-02', 3000),
      tx('2026-11-10', 1000, 't'),
      tx('2026-11-10', 1500, 't', 'refund'),
    ])
    expect(spent).toBe(2500)
    expect(today).toBe(0)
    expect(categories).toEqual([{ name: 'Food', value: 3000 }])
  })

  it('shows the week from Sunday to Saturday, with the days to come left open', () => {
    const { week, weekday, today } = month([
      tx('2026-11-07', 900), // The Saturday before.
      tx('2026-11-08', 100),
      tx('2026-11-10', 300),
      tx('2026-11-10', 50),
    ])
    expect(week).toEqual([100, 0, 350, null, null, null, null])
    expect(weekday).toBe(2)
    expect(today).toBe(350)
  })

  it('keeps the days of a week that began last month', () => {
    // Wednesday 2 December 2026; its Sunday is 29 November.
    const { week, spent } = month(
      [tx('2026-11-29', 100), tx('2026-12-01', 200)],
      new Date(2026, 11, 2, 9),
    )
    expect(week).toEqual([100, 0, 200, 0, null, null, null])
    expect(spent).toBe(200)
  })

  it('compares with last month up to the same day', () => {
    const { lastMonth } = month([
      tx('2026-10-01', 400),
      tx('2026-10-10', 100),
      tx('2026-10-11', 5000),
      tx('2026-09-05', 7000),
    ])
    expect(lastMonth).toBe(500)
  })

  it('compares with all of a shorter last month, also across a new year', () => {
    expect(month([tx('2026-02-28', 800)], new Date(2026, 2, 31, 9)).lastMonth).toBe(800)
    expect(month([tx('2026-12-30', 600)], new Date(2027, 0, 31, 9)).lastMonth).toBe(600)
  })
})
