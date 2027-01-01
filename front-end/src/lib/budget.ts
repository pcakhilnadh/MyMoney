import type { Budget, Category } from '@/db/types'

/**
 * The monthly total budget is stored as a category-less Budget row with this
 * reserved name, so it syncs like any other budget without a schema change.
 */
export const TOTAL_BUDGET_NAME = 'Total monthly budget'

export function isTotalBudget(budget: Budget): boolean {
  return budget.category_id === null && budget.name === TOTAL_BUDGET_NAME
}

export function findTotalBudget(budgets: Budget[]): Budget | undefined {
  return budgets.find(isTotalBudget)
}

/**
 * Monthly budgets set on individual categories (everything except the total). A category's
 * yearly budget is always its monthly budget × 12.
 */
export function categoryBudgets(budgets: Budget[]): Budget[] {
  return budgets.filter((budget) => !isTotalBudget(budget))
}

/** What someone still has to set up: a monthly budget first, then its share for one category. */
export function missingBudgetStep(budgets: Budget[]): 'total' | 'allocation' | null {
  if (!findTotalBudget(budgets)) return 'total'
  return categoryBudgets(budgets).length === 0 ? 'allocation' : null
}

/** The category's monthly budget, matching older rows by name when they lack an id. */
export function findBudgetFor(
  budgets: Budget[],
  categoryId: string,
  categoryName?: string,
): Budget | undefined {
  return categoryBudgets(budgets).find(
    (item) =>
      item.category_id === categoryId ||
      (!item.category_id && !!categoryName && item.name === categoryName),
  )
}

/**
 * The monthly amount stored for a yearly figure. Budgets are always monthly; a yearly entry is
 * split into 12, rounding up to the paisa so the year (monthly × 12) is never short.
 */
export function monthlyFromYearly(yearlyMinor: number): number {
  return Math.ceil(yearlyMinor / 12)
}

/** How much of the monthly total the category budgets take. */
export function totalAllocated(budgets: Budget[], excludeId?: string | null): number {
  return categoryBudgets(budgets)
    .filter((budget) => budget.id !== excludeId)
    .reduce((sum, budget) => sum + budget.amount_minor, 0)
}

/**
 * How far category budgets would go past the monthly total if one of `monthlyMinor`
 * (replacing `excludeId`) were saved. 0 when within it or without a total.
 * Over-allocating is allowed; this only drives a warning.
 */
export function overAllocationAfter(
  budgets: Budget[],
  monthlyMinor: number,
  excludeId?: string | null,
): number {
  const total = findTotalBudget(budgets)
  if (!total) return 0
  return Math.max(totalAllocated(budgets, excludeId) + monthlyMinor - total.amount_minor, 0)
}

/** Why the total cannot be set to this amount, or null when it is allowed. */
export function totalBudgetError(amountMinor: number): string | null {
  if (amountMinor <= 0) return 'Enter an amount greater than zero.'
  return null
}

export interface AllocationRow {
  categoryId: string | null
  name: string
  budget: Budget | null
  /** The monthly budget (0 without one). */
  perMonth: number
  /** Share of the monthly total (0-1+); 0 without a total. */
  share: number
}

export interface AllocationPlan {
  total: number | null
  allocated: number
  /** Monthly total not given to any category (0 when over-allocated or without a total). */
  left: number
  /** Allocated beyond the monthly total. */
  over: number
  /** Budgeted categories (largest share first), then the rest by name. */
  rows: AllocationRow[]
}

/**
 * How the monthly total is split: every visible expense category with its monthly budget,
 * plus budgets whose category is no longer listed.
 */
export function allocationPlan(
  budgets: Budget[],
  categories: Pick<Category, 'id' | 'name' | 'transaction_type' | 'status' | 'is_hidden'>[],
): AllocationPlan {
  const total = findTotalBudget(budgets)?.amount_minor ?? null
  const visible = categories.filter(
    (c) => c.transaction_type === 'expense' && c.status === 'active' && !c.is_hidden,
  )
  const used = new Set<string>()
  const row = (categoryId: string | null, name: string, budget: Budget | null): AllocationRow => {
    const perMonth = budget?.amount_minor ?? 0
    return { categoryId, name, budget, perMonth, share: total ? perMonth / total : 0 }
  }
  const rows = visible.map((c) => {
    const budget = findBudgetFor(budgets, c.id, c.name) ?? null
    if (budget) used.add(budget.id)
    return row(c.id, c.name, budget)
  })
  for (const budget of categoryBudgets(budgets))
    if (!used.has(budget.id)) rows.push(row(budget.category_id, budget.name, budget))
  rows.sort(
    (a, b) =>
      Number(!!b.budget) - Number(!!a.budget) ||
      b.perMonth - a.perMonth ||
      a.name.localeCompare(b.name),
  )
  const allocated = totalAllocated(budgets)
  return {
    total,
    allocated,
    left: total === null ? 0 : Math.max(total - allocated, 0),
    over: total === null ? 0 : Math.max(allocated - total, 0),
    rows,
  }
}
