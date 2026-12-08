import { budgetsRepo, categoriesRepo } from '@/db/repos'
import type { Budget, Category } from '@/db/types'
import { categoryBudgets } from '@/lib/budget'
import { currentMonth } from '@/lib/summary'

/** The category's own monthly allocation, if it has one. */
export function findCategoryBudget(budgets: Budget[], category: Category): Budget | undefined {
  return categoryBudgets(budgets).find(
    (item) =>
      item.category_id === category.id || (!item.category_id && item.name === category.name),
  )
}

/** Hides a category and releases its share of the monthly budget. */
export async function hideCategory(category: Category, budgets: Budget[]): Promise<void> {
  const budget = findCategoryBudget(budgets, category)
  if (budget) await budgetsRepo.remove(budget.id)
  await categoriesRepo.update(category.id, { is_hidden: true })
}

export async function showCategory(category: Category): Promise<void> {
  await categoriesRepo.update(category.id, { is_hidden: false })
}

/** The trimmed name, or why it can't be used (empty, or another category of the type has it). */
export function categoryNameError(
  name: string,
  category: Category,
  categories: Category[],
): string | null {
  const key = name.trim().toLocaleLowerCase()
  if (!key) return 'Enter a name.'
  const taken = categories.some(
    (c) =>
      c.id !== category.id &&
      c.status === 'active' &&
      c.transaction_type === category.transaction_type &&
      c.name.trim().toLocaleLowerCase() === key,
  )
  return taken ? 'A category with this name already exists.' : null
}

/** Renames a category, and its budget with it (budgets carry the category's name). */
export async function renameCategory(
  category: Category,
  name: string,
  budgets: Budget[],
): Promise<void> {
  const next = name.trim()
  if (next === category.name) return
  const budget = findCategoryBudget(budgets, category)
  await categoriesRepo.update(category.id, { name: next })
  if (budget) await budgetsRepo.update(budget.id, { name: next, category_id: category.id })
}

/** Saves a category's monthly budget (creating it, or changing the one it has). */
export async function saveCategoryBudget(
  category: Category,
  monthly: number,
  existing: Budget | undefined,
  currency: string,
): Promise<void> {
  const values = {
    group_id: null,
    category_id: category.id,
    name: category.name,
    amount_minor: monthly,
    currency,
    period: 'monthly' as const,
    period_start: existing?.period_start ?? `${currentMonth()}-01`,
    period_end: null,
    alert_threshold_percent: existing?.alert_threshold_percent ?? 80,
    is_active: true,
  }
  if (existing) await budgetsRepo.update(existing.id, values)
  else await budgetsRepo.create(values)
}
