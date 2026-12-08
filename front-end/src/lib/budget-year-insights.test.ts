import { describe, expect, it } from 'vitest'
import type { Category, Transaction } from '@/db/types'
import { TOTAL_BUDGET_NAME } from './budget'
import { budget } from './budget.fixture'
import { computeYearInsights } from './budget-year-insights'

const tx = (id: string, categoryId: string | null, amount: number, date: string) =>
  ({
    id,
    category_id: categoryId,
    amount_minor: amount,
    transaction_date: `${date}T10:00:00.000Z`,
    transaction_type: 'expense',
    title: id,
  }) as Transaction

const cats = [
  { id: 'travel', name: 'Travel' },
  { id: 'food', name: 'Food' },
] as Category[]

describe('year insights', () => {
  const txs = [
    tx('goa', 'travel', 50_000, '2026-03-10'),
    tx('japan', 'travel', 60_000, '2026-10-10'),
    tx('lunch', 'food', 2_000, '2026-02-01'),
    tx('old', 'food', 1_000, '2025-02-01'),
  ]
  const result = computeYearInsights({
    txs,
    cats,
    budgets: [
      budget('t', 20_000, null, TOTAL_BUDGET_NAME),
      budget('tr', 10_000, 'travel', 'Travel'),
    ],
    year: 2026,
    today: '2026-12-08',
    fmt: String,
  })

  it('compares the year with the monthly total × 12', () => {
    expect(result.total).toBe(240_000)
    expect(result.spent).toBe(112_000)
    expect(result.daysLeft).toBe(1)
    expect(result.lastMonthToDate).toBe(1_000)
  })

  it('judges a monthly budget on its annual figure', () => {
    const travel = result.rows.find((r) => r.name === 'Travel')!
    expect(travel.allocated).toBe(120_000)
    expect(travel.spent).toBe(110_000)
    expect(travel.status).toBe('near')
    expect(result.rows.find((r) => r.name === 'Food')?.status).toBe('unbudgeted')
  })

  it('finds what stands out in the year', () => {
    const ids = result.insights.map((i) => i.id)
    expect(ids).toContain('months-over')
    expect(ids).toContain('categories-near')
    expect(result.insights.find((i) => i.title === 'Biggest month')?.detail).toMatch(/^Oct/)
    expect(result.insights.find((i) => i.id === 'months-over')?.value).toBe('2 of 12')
  })
})
