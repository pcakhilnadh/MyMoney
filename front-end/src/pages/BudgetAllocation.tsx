import { useLiveQuery } from 'dexie-react-hooks'
import { BudgetAllocate } from '@/components/BudgetAllocate'
import { BudgetHeader } from '@/components/BudgetHeader'
import { db } from '@/db/db'
import { budgetsRepo, transactionsRepo } from '@/db/repos'
import { spendByCategory } from '@/lib/budget-periods'
import { formatMonth, shiftMonth } from '@/lib/months'
import { useBudgetPeriod } from '@/lib/useBudgetPeriod'
import { useCurrency } from '@/money/CurrencyContext'

/**
 * Splits the monthly budget across categories, editing each one in place: the monthly plan, or
 * a yearly projection (× 12) next to the year's spending. Yearly edits are saved monthly (÷ 12).
 */
export default function BudgetAllocation() {
  const { currency } = useCurrency()
  const periodState = useBudgetPeriod()
  const { period, month, year, thisMonth, thisYear } = periodState
  const yearly = period === 'year'

  const budgets = useLiveQuery(() => budgetsRepo.list(), [])
  const cats = useLiveQuery(() => db.categories.toArray(), []) ?? []
  const start = yearly ? `${year}-01-01` : `${month}-01`
  const end = yearly ? `${year + 1}-01-01` : `${shiftMonth(month, 1)}-01`
  const txs = useLiveQuery(() => transactionsRepo.listByDateRange(start, end), [start, end]) ?? []

  const spendLabel = yearly
    ? year === thisYear
      ? 'this year'
      : `in ${year}`
    : month === thisMonth
      ? 'this month'
      : `in ${formatMonth(month, 'short')}`

  return (
    <BudgetHeader
      back="/money/budgets"
      title="Allocate"
      subtitle="Split it across categories"
      state={periodState}
    >
      {budgets && (
        <BudgetAllocate
          budgets={budgets}
          cats={cats}
          yearly={yearly}
          spend={spendByCategory(txs, yearly ? `${year}-` : month)}
          spendLabel={spendLabel}
          currency={currency}
        />
      )}
    </BudgetHeader>
  )
}
