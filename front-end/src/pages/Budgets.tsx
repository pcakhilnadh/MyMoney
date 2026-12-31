import { useLiveQuery } from 'dexie-react-hooks'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { BudgetHeader } from '@/components/BudgetHeader'
import { BudgetOverview } from '@/components/BudgetOverview'
import { MonthStrip } from '@/components/MonthStrip'
import { db } from '@/db/db'
import { budgetsRepo, transactionsRepo } from '@/db/repos'
import { computeBudgetInsights } from '@/lib/budget-insights'
import { computeYearInsights } from '@/lib/budget-year-insights'
import { stripLabel } from '@/lib/budget-periods'
import { formatShortMinor } from '@/lib/money'
import { formatMonth, shiftMonth } from '@/lib/months'
import { currentDay } from '@/lib/summary'
import { useBudgetPeriod } from '@/lib/useBudgetPeriod'
import { useCurrency } from '@/money/CurrencyContext'

/**
 * Spending against the budgets, for a month or a year. The month judges each category on its
 * monthly budget; the year on its yearly budget (the monthly budget × 12), with its spend month
 * by month. Budgets are split across categories on the Allocate page.
 */
export default function Budgets() {
  const { currency } = useCurrency()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const periodState = useBudgetPeriod()
  const { period, month, year, thisMonth, query } = periodState
  const today = currentDay()

  const savedBudgets = useLiveQuery(() => budgetsRepo.list(), [])
  const budgets = savedBudgets ?? []
  const cats = useLiveQuery(() => db.categories.toArray(), []) ?? []
  // Read only what the view needs from the date index: the year or the month, plus the one
  // before it to compare with.
  const start = period === 'year' ? `${year - 1}-01-01` : `${shiftMonth(month, -1)}-01`
  const end = period === 'year' ? `${year + 1}-01-01` : `${shiftMonth(month, 1)}-01`
  const txs = useLiveQuery(() => transactionsRepo.listByDateRange(start, end), [start, end]) ?? []

  const editTotal = () => navigate('/money/budgets/edit?total=1')
  const allocatePath = `/money/budgets/allocate${query}`
  const allocate = () => navigate(allocatePath)

  const money = (minor: number) => formatShortMinor(minor, currency)

  // Allocate used to be a tab here.
  if (params.get('view') === 'allocate') return <Navigate to={allocatePath} replace />

  return (
    <BudgetHeader title="Budgets" subtitle="Spending against your plan" state={periodState}>
      {/* Wait for the budgets, so someone who has one never sees the prompt to set it. */}
      {savedBudgets === undefined
        ? null
        : period === 'month'
          ? renderMonthView()
          : renderYearView()}
    </BudgetHeader>
  )

  function renderYearView() {
    const data = computeYearInsights({ txs, cats, budgets, year, today, fmt: money })
    const { overview } = data
    const judged = overview.judgedMonths
    const rowMonths = new Map(overview.rows.map((r) => [r.categoryId, r]))
    return (
      <BudgetOverview
        data={data}
        scope={{
          kind: 'year',
          label: String(year),
          query: `year=${year}`,
          step: Math.max(judged, 1),
          steps: 12,
          elapsed: data.elapsed,
        }}
        currency={currency}
        onEdit={editTotal}
        onAddBudget={allocate}
        chart={
          <MonthStrip
            months={overview.months}
            judged={judged}
            limit={overview.monthlyTotal}
            height={56}
            showLetters
            label={stripLabel('Spending', overview, judged, money)}
          />
        }
        rowExtra={(categoryId) => {
          const row = rowMonths.get(categoryId)
          if (!row) return null
          return (
            <MonthStrip
              months={row.months}
              judged={judged}
              limit={row.budget ? row.budget.amount_minor : null}
              height={18}
              label={stripLabel(row.name, row, judged, money)}
            />
          )
        }}
      />
    )
  }

  function renderMonthView() {
    const isCurrent = month === thisMonth
    const [y, m] = month.split('-').map(Number)
    const daysInMonth = new Date(y, m, 0).getDate()
    const dayOfMonth = isCurrent ? Number(today.slice(8, 10)) : daysInMonth
    const insights = computeBudgetInsights({
      txs,
      cats,
      budgets,
      month,
      prevMonth: shiftMonth(month, -1),
      dayOfMonth,
      daysInMonth,
      fmt: money,
    })
    return (
      <BudgetOverview
        data={insights}
        scope={{
          kind: 'month',
          label: formatMonth(month),
          query: `month=${month}`,
          step: dayOfMonth,
          steps: daysInMonth,
          elapsed: dayOfMonth / daysInMonth,
        }}
        currency={currency}
        onEdit={editTotal}
        onAddBudget={allocate}
      />
    )
  }
}
