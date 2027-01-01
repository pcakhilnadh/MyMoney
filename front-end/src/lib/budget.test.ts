import { describe, expect, it } from 'vitest'
import {
  TOTAL_BUDGET_NAME,
  allocationPlan,
  categoryBudgets,
  findBudgetFor,
  findTotalBudget,
  monthlyFromYearly,
  overAllocationAfter,
  totalAllocated,
  totalBudgetError,
  missingBudgetStep,
} from './budget'
import { budget } from './budget.fixture'

const total = (amount: number) => budget('t', amount, null, TOTAL_BUDGET_NAME)

describe('budgets', () => {
  it('keeps the total apart from category budgets', () => {
    const all = [total(1000), budget('a', 300, 'c1', 'Food')]
    expect(findTotalBudget(all)?.id).toBe('t')
    expect(categoryBudgets(all).map((b) => b.id)).toEqual(['a'])
  })

  it('finds a category budget by id or, for old rows, by name', () => {
    const all = [budget('a', 300, null, 'Food'), budget('b', 100, 'c2', 'Fuel')]
    expect(findBudgetFor(all, 'c2')?.id).toBe('b')
    expect(findBudgetFor(all, 'c9', 'Food')?.id).toBe('a')
    expect(findBudgetFor(all, 'c9')).toBeUndefined()
  })
})

describe('yearly entries', () => {
  it('store a monthly amount, rounding the paisa up so the year is covered', () => {
    expect(monthlyFromYearly(12_000_000)).toBe(1_000_000)
    // ₹1,00,000 a year: ₹8,333.34 a month, ₹1,00,000.08 projected.
    expect(monthlyFromYearly(10_000_000)).toBe(833_334)
    expect(monthlyFromYearly(10_000_000) * 12).toBeGreaterThanOrEqual(10_000_000)
  })
})

describe('allocating the monthly total', () => {
  it('adds up the category budgets', () => {
    const all = [total(1000), budget('a', 300, 'c1', 'Food'), budget('b', 100, 'c2', 'Fuel')]
    expect(totalAllocated(all)).toBe(400)
    expect(totalAllocated(all, 'a')).toBe(100)
  })

  it('reports how far a budget would over-allocate, without blocking it', () => {
    const all = [total(1000), budget('a', 600, 'c1', 'Food')]
    expect(overAllocationAfter(all, 400)).toBe(0)
    expect(overAllocationAfter(all, 450)).toBe(50)
    expect(overAllocationAfter(all, 1000, 'a')).toBe(0)
    expect(overAllocationAfter([budget('a', 600, 'c1', 'Food')], 5000)).toBe(0)
  })

  it('only asks the total to be above zero', () => {
    expect(totalBudgetError(0)).toMatch(/greater than zero/)
    expect(totalBudgetError(1)).toBeNull()
  })
})

describe('allocation plan', () => {
  const cats = [
    { id: 'food', name: 'Food', transaction_type: 'expense', status: 'active', is_hidden: false },
    {
      id: 'ins',
      name: 'Insurance',
      transaction_type: 'expense',
      status: 'active',
      is_hidden: false,
    },
    { id: 'gym', name: 'Gym', transaction_type: 'expense', status: 'active', is_hidden: false },
    { id: 'old', name: 'Old', transaction_type: 'expense', status: 'active', is_hidden: true },
    { id: 'pay', name: 'Salary', transaction_type: 'income', status: 'active', is_hidden: false },
  ] as const
  const all = [
    total(10_000),
    budget('f', 3_000, 'food', 'Food'),
    budget('i', 1_000, 'ins', 'Insurance'),
    budget('x', 500, 'gone', 'Gone'),
  ]

  it('lists every visible expense category with its share, budgeted first', () => {
    const plan = allocationPlan(all, [...cats])
    expect(plan.rows.map((r) => [r.name, r.perMonth])).toEqual([
      ['Food', 3_000],
      ['Insurance', 1_000],
      ['Gone', 500],
      ['Gym', 0],
    ])
    expect(plan.rows[0].share).toBe(0.3)
    expect(plan.allocated).toBe(4_500)
    expect(plan.left).toBe(5_500)
    expect(plan.over).toBe(0)
  })

  it('reports over-allocation and works without a total', () => {
    const over = allocationPlan([total(4_000), ...all.slice(1)], [...cats])
    expect(over.left).toBe(0)
    expect(over.over).toBe(500)
    const none = allocationPlan(all.slice(1), [...cats])
    expect(none.total).toBeNull()
    expect(none.rows[0].share).toBe(0)
  })
})

describe('missingBudgetStep', () => {
  const total = budget('total', 5_000_00, null, TOTAL_BUDGET_NAME)
  const food = budget('food', 1_000_00, 'food', 'Food & Dining')
  it('asks for the monthly budget first, then for one allocation', () => {
    expect(missingBudgetStep([])).toBe('total')
    expect(missingBudgetStep([food])).toBe('total')
    expect(missingBudgetStep([total])).toBe('allocation')
    expect(missingBudgetStep([total, food])).toBe(null)
  })
})
