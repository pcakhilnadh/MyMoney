import { txDay } from '@/lib/transaction-time'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { BarChartCard } from '@/components/kit'
import { BudgetsCard } from '@/components/BudgetsCard'
import { topBudgetRows } from '@/lib/budget-overview'
import { DueAlerts } from '@/components/DueAlerts'
import { HomePage } from '@/components/Page'
import { RecentLedger } from '@/components/RecentLedger'
import { SpendPaceCard } from '@/components/SpendPaceCard'
import { computeSpendPace } from '@/lib/spend-pace'
import { SpendingOverview } from '@/components/SpendingOverview'
import { db } from '@/db/db'
import { budgetsRepo, transactionsRepo } from '@/db/repos'
import { computeMonthSpending } from '@/lib/month-spending'
import { findTotalBudget } from '@/lib/budget'
import { currentDay, currentMonth } from '@/lib/summary'
import { useCurrency } from '@/money/CurrencyContext'

const spendingPeriod = () => {
  const now = new Date()
  return {
    today: currentDay(now),
    month: currentMonth(now),
    monthLabel: now.toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
  }
}

const CHART_MONTHS = 6

/** First day (YYYY-MM-DD) of the month `offset` months after `year`/`month` (1-based). */
const monthStart = (year: number, month: number, offset = 0) => {
  const d = new Date(year, month - 1 + offset, 1)
  return `${currentMonth(d)}-01`
}

/** The 6-month chart window ending `pagesBack` windows before this month, read from the index. */
function useMonthlyChart(pagesBack: number) {
  const now = new Date()
  const [y, m] = [now.getFullYear(), now.getMonth() + 1]
  const endOffset = -pagesBack * CHART_MONTHS
  const start = monthStart(y, m, endOffset - (CHART_MONTHS - 1))
  const end = monthStart(y, m, endOffset + 1)
  const totals = useLiveQuery(() => transactionsRepo.monthlyExpenseTotals(start, end), [start, end])
  const hasOlder = useLiveQuery(() => transactionsRepo.hasByDateBefore(start), [start]) ?? false
  const months = Array.from(
    { length: CHART_MONTHS },
    (_, i) => new Date(y, m - 1 + endOffset - (CHART_MONTHS - 1) + i, 1),
  )
  const data = months.map((d) => ({
    name: d.toLocaleString('en', { month: 'short' }),
    value: (totals?.get(currentMonth(d)) ?? 0) / 100,
  }))
  const first = months[0]
  const last = months[months.length - 1]
  const label =
    first.getFullYear() === last.getFullYear()
      ? `${data[0].name} – ${data[data.length - 1].name} ${last.getFullYear()}`
      : `${data[0].name} ${String(first.getFullYear()).slice(2)} – ${data[data.length - 1].name} ${String(last.getFullYear()).slice(2)}`
  return { data, label, hasOlder, key: start }
}

export default function Home() {
  const { currency } = useCurrency()
  const [pagesBack, setPagesBack] = useState(0)
  const chart = useMonthlyChart(pagesBack)
  const period = spendingPeriod()
  // The cards above the chart are about this month; only the top also looks at the last one.
  const [year, monthNo] = period.month.split('-').map(Number)
  const loadedTxs = useLiveQuery(
    () =>
      transactionsRepo.listByDateRange(monthStart(year, monthNo, -1), monthStart(year, monthNo, 1)),
    [period.month],
  )
  const loadedBudgets = useLiveQuery(() => budgetsRepo.list(), [])
  const txs = (loadedTxs ?? []).filter((t) => txDay(t.transaction_date).startsWith(period.month))
  const budgets = loadedBudgets ?? []
  const cats = useLiveQuery(() => db.categories.toArray(), []) ?? []
  const now = new Date()
  const dayOfMonth = now.getDate()
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const budgetMinor = findTotalBudget(budgets)?.amount_minor ?? null
  const pace = computeSpendPace({
    txs,
    month: period.month,
    dayOfMonth,
    daysInMonth,
    budget: budgetMinor,
  })
  // Only once both are read, so it never asks for a budget that is already set.
  const month =
    loadedTxs &&
    loadedBudgets &&
    computeMonthSpending({ txs: loadedTxs, cats, now, budget: budgetMinor })

  // A new user's chart would only be empty.
  const hasTransactions = useLiveQuery(() => transactionsRepo.hasAny(), []) ?? false

  // Pace needs a budget to compare against and something spent this month.
  const hasTxThisMonth = txs.length > 0

  const budgetRows = topBudgetRows({ txs, cats, budgets, month: period.month, limit: 5 })
  // Without any budget every row would only ask for one, as the top of the page already does.
  const hasBudgets = budgetMinor !== null || budgetRows.some((row) => row.ratio !== null)

  return (
    <HomePage
      name="Home"
      top={
        month && (
          <SpendingOverview
            data={month}
            currency={currency}
            monthLabel={period.monthLabel}
            dayOfMonth={dayOfMonth}
            daysInMonth={daysInMonth}
          />
        )
      }
    >
      <DueAlerts />

      {budgetMinor !== null && hasTxThisMonth && (
        <SpendPaceCard
          pace={pace}
          budget={budgetMinor}
          dayOfMonth={dayOfMonth}
          daysInMonth={daysInMonth}
          monthStart={new Date(now.getFullYear(), now.getMonth(), 1)}
          currency={currency}
        />
      )}

      {hasBudgets && <BudgetsCard rows={budgetRows} currency={currency} />}

      {hasTransactions && (
        <BarChartCard
          key={chart.key}
          title={pagesBack === 0 ? 'Last 6 months' : 'Monthly spending'}
          data={chart.data}
          budget={budgetMinor === null ? null : budgetMinor / 100}
          paging={{
            label: chart.label,
            canPrev: chart.hasOlder,
            canNext: pagesBack > 0,
            onPrev: () => setPagesBack((n) => n + 1),
            onNext: () => setPagesBack((n) => Math.max(n - 1, 0)),
          }}
        />
      )}
      <RecentLedger />
    </HomePage>
  )
}
