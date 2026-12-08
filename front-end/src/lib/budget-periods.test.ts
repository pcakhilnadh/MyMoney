import { describe, expect, it } from 'vitest'
import type { Category, Transaction } from '@/db/types'
import { TOTAL_BUDGET_NAME } from './budget'
import { budget } from './budget.fixture'
import {
  computeYearOverview,
  monthEnd,
  monthGrid,
  monthsSoFar,
  spendBetween,
  spendByCategory,
  yearElapsed,
} from './budget-periods'

function tx(
  id: string,
  date: string,
  amount: number,
  categoryId: string | null,
  type: Transaction['transaction_type'] = 'expense',
): Transaction {
  return {
    id,
    account_id: null,
    transfer_to_account_id: null,
    category_id: categoryId,
    group_id: null,
    context: 'personal',
    transaction_type: type,
    title: id,
    long_description: null,
    merchant: null,
    amount_minor: amount,
    currency: 'INR',
    transaction_date: `${date}T09:00:00.000Z`,
    notes: null,
    is_shared: false,
    split_method: null,
    version: 1,
    sync_state: 'synced',
    status: 'active',
    created_at: '',
    updated_at: '',
  }
}

const cat = (id: string, name: string) => ({ id, name }) as Category

describe('periods', () => {
  it('knows month ends, including leap years', () => {
    expect(monthEnd('2026-02')).toBe('2026-02-28')
    expect(monthEnd('2028-02')).toBe('2028-02-29')
    expect(monthEnd('2026-12')).toBe('2026-12-31')
  })

  it('measures how much of a year has passed', () => {
    expect(yearElapsed(2026, '2025-12-31')).toBe(0)
    expect(yearElapsed(2026, '2026-07-02')).toBeCloseTo(0.5, 2)
    expect(yearElapsed(2026, '2027-01-01')).toBe(1)
  })

  it('counts the months of a year so far', () => {
    expect(monthsSoFar(2025, '2026-12-08')).toBe(12)
    expect(monthsSoFar(2026, '2026-03-08')).toBe(3)
    expect(monthsSoFar(2027, '2026-12-08')).toBe(0)
  })

  it('nets refunds per category and month', () => {
    const txs = [
      tx('a', '2026-02-01', 10_000, 'ins'),
      tx('r', '2026-02-03', 4_000, 'ins', 'refund'),
      tx('b', '2025-12-31', 9_999, 'ins'),
    ]
    expect(spendBetween(txs, 'ins', '2026-01-01', '2026-12-31')).toBe(6_000)
    expect(spendByCategory(txs, '2026-02').get('ins')).toBe(6_000)
  })
})

describe('year overview', () => {
  it('groups spend by category and month', () => {
    const grid = monthGrid(
      [
        tx('a', '2026-01-05', 100, 'food'),
        tx('b', '2026-03-05', 50, 'food'),
        tx('c', '2025-03-05', 50, 'food'),
      ],
      2026,
    )
    expect(grid.get('food')).toEqual([100, 0, 50, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  })

  it('judges a monthly budget on its annual amount (× 12), so two trips are not overspending', () => {
    const travel = budget('tr', 10_000, 'travel', 'Travel')
    const txs = [tx('a', '2026-03-10', 50_000, 'travel'), tx('b', '2026-10-10', 60_000, 'travel')]
    const view = computeYearOverview({
      txs,
      cats: [cat('travel', 'Travel')],
      budgets: [travel],
      year: 2026,
      today: '2026-12-08',
    })
    const row = view.rows[0]
    expect(row.annual).toBe(120_000)
    expect(row.total).toBe(110_000)
    // Two months went past the monthly figure, but the year is within budget.
    expect(row.overMonths).toBe(2)
    expect(row.status).toBe('near')
    expect(row.months[2]).toBe(50_000)
  })

  it('compares the year with the monthly total × 12 and counts months over it', () => {
    const view = computeYearOverview({
      txs: [tx('a', '2026-01-10', 1_500, null), tx('b', '2026-02-10', 500, 'food')],
      cats: [cat('food', 'Food')],
      budgets: [budget('t', 1_000, null, TOTAL_BUDGET_NAME), budget('f', 400, 'food', 'Food')],
      year: 2026,
      today: '2026-02-28',
    })
    expect(view.plan).toBe(12_000)
    expect(view.spent).toBe(2_000)
    expect(view.overMonths).toBe(1)
    expect(view.months.slice(0, 2)).toEqual([1_500, 500])
    expect(view.rows.map((r) => r.name)).toEqual(['Uncategorised', 'Food'])
    expect(view.rows[0].status).toBe('unbudgeted')
  })

  it('lists budgeted categories even before anything is spent', () => {
    const view = computeYearOverview({
      txs: [],
      cats: [cat('food', 'Food')],
      budgets: [budget('f', 400, 'food', 'Food')],
      year: 2026,
      today: '2026-02-28',
    })
    expect(view.rows).toHaveLength(1)
    expect(view.rows[0].status).toBe('ok')
  })
})
