import { describe, expect, it } from 'vitest'
import type { Category, Transaction } from '@/db/types'
import { computeMonthSpending } from './month-spending'

const cat = (id: string, name: string) => ({ id, name }) as Category
const tx = (
  id: string,
  categoryId: string,
  amount: number,
  date: string,
  type = 'expense',
): Transaction =>
  ({
    id,
    category_id: categoryId,
    amount_minor: amount,
    transaction_date: `${date}T10:00:00.000Z`,
    transaction_type: type,
  }) as Transaction

const cats = [cat('f', 'Food'), cat('t', 'Travel')]
const base = { cats, month: '2026-11', today: '2026-11-10', dayOfMonth: 10, daysInMonth: 30 }

describe('computeMonthSpending', () => {
  it('computes safe-to-spend from the remaining budget over the days left', () => {
    // budget 30000, 6000 spent before today, 1000 today; 21 days left including today.
    const txs = [tx('1', 'f', 6000, '2026-11-03'), tx('2', 't', 1000, '2026-11-10')]
    const month = computeMonthSpending({ ...base, txs, budget: 30000 })
    // (30000 - 6000) / 21 = 1142, minus 1000 already spent today
    expect(month.safeToday).toBe(142)
    expect(month.spent).toBe(7000)
    expect(month.today).toBe(1000)
    expect(month.categories[0]).toEqual({ name: 'Food', value: 6000 })
  })

  it('has nothing safe to spend once the budget is used up', () => {
    const txs = [tx('1', 'f', 40000, '2026-11-02')]
    const month = computeMonthSpending({ ...base, txs, budget: 30000 })
    expect(month.safeToday).toBe(0)
    expect(month.spent).toBe(40000)
  })

  it('has no daily amount without a budget', () => {
    const txs = [tx('1', 'f', 3000, '2026-11-02'), tx('2', 't', 1000, '2026-11-03')]
    const month = computeMonthSpending({ ...base, txs, budget: null })
    expect(month.safeToday).toBeNull()
    expect(month.categories.map((c) => c.value)).toEqual([3000, 1000])
  })

  it('takes refunds off the total, today and their category', () => {
    const txs = [
      tx('1', 'f', 3000, '2026-11-02'),
      tx('2', 't', 1000, '2026-11-10'),
      tx('3', 't', 1500, '2026-11-10', 'refund'),
      tx('4', 'f', 9000, '2026-11-10', 'income'),
    ]
    const month = computeMonthSpending({ ...base, txs, budget: 30000 })
    expect(month.spent).toBe(2500)
    expect(month.today).toBe(0)
    expect(month.categories).toEqual([{ name: 'Food', value: 3000 }])
  })
})
