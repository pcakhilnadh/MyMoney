import { useDialog } from '@/components/DialogProvider'
import { budgetsRepo } from '@/db/repos'
import type { Budget, Category } from '@/db/types'
import { findCategoryBudget, hideCategory, showCategory } from '@/lib/hide-category'
import { formatShortMinor } from '@/lib/money'
import { useCurrency } from '@/money/CurrencyContext'

/**
 * Hides or shows a category. Hiding one with a budget asks first and clears the budget, so a
 * hidden category never takes a share of the monthly total. Resolves true when it changed.
 */
export function useToggleHidden() {
  const { confirm } = useDialog()
  const { currency } = useCurrency()
  return async (category: Category, budgets: Budget[]): Promise<boolean> => {
    if (category.is_hidden) {
      await showCategory(category)
      return true
    }
    const budget = findCategoryBudget(budgets, category)
    if (budget) {
      const ok = await confirm({
        title: `Hide ${category.name}?`,
        message: `This also frees up its ${formatShortMinor(budget.amount_minor, currency)} monthly budget.`,
        confirmLabel: 'Hide category',
      })
      if (!ok) return false
    }
    await hideCategory(category, budgets)
    return true
  }
}

/**
 * Frees a category's budget: the amount goes back to unallocated; the category and its spending
 * stay. Asks first. Resolves true when it was freed.
 */
export function useFreeUpBudget() {
  const { confirm } = useDialog()
  const { currency } = useCurrency()
  return async (category: Category, budget: Budget): Promise<boolean> => {
    const amount = formatShortMinor(budget.amount_minor, currency)
    const ok = await confirm({
      title: `Free up ${amount} from ${category.name}?`,
      message: `${amount} a month goes back to unallocated.`,
      confirmLabel: 'Free up',
    })
    if (!ok) return false
    await budgetsRepo.remove(budget.id)
    return true
  }
}
