import { Plus } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PageHeader, SegmentedControl } from '@/components/kit'
import { BudgetAllocate } from '@/components/BudgetAllocate'
import { BudgetOverview } from '@/components/BudgetOverview'
import { MonthStrip } from '@/components/MonthStrip'
import { PeriodPager } from '@/components/PeriodPager'
import { db } from '@/db/db'
import { budgetsRepo, transactionsRepo } from '@/db/repos'
import { computeBudgetInsights } from '@/lib/budget-insights'
import { computeYearInsights } from '@/lib/budget-year-insights'
import { spendByCategory, stripLabel } from '@/lib/budget-periods'
import { formatShortMinor } from '@/lib/money'
import { formatMonth, shiftMonth } from '@/lib/months'
import { currentDay, currentMonth } from '@/lib/summary'
import { useCurrency } from '@/money/CurrencyContext'

type Tab = 'budget' | 'allocate'

const raised =
  'bg-gradient-to-br from-[#2a3260] to-[#1a2147] shadow-[3px_3px_8px_rgba(0,0,0,0.5),-1px_-1px_4px_rgba(148,176,255,0.1),inset_0_1px_0_rgba(255,255,255,0.1)] transition-[transform,box-shadow] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
type Period = 'month' | 'year'

/** A small Month / Year switch that sits beside the period arrows. */
function PeriodToggle({ value, onChange }: { value: Period; onChange: (next: Period) => void }) {
  return (
    <div
      role="group"
      aria-label="Budget period"
      className="flex shrink-0 rounded-xl bg-[#0a0e1a] p-0.5 shadow-[inset_2px_2px_5px_rgba(0,0,0,0.6)]"
    >
      {(['month', 'year'] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={`rounded-[10px] px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            value === option
              ? 'bg-gradient-to-br from-[#2a3260] to-[#1a2147] text-white shadow-[2px_2px_5px_rgba(0,0,0,0.5)]'
              : 'text-white/55 hover:text-white/80'
          }`}
        >
          {option === 'month' ? 'Month' : 'Year'}
        </button>
      ))}
    </div>
  )
}

/**
 * Two tabs, as before: **Budget** tracks spending against the budgets and **Allocate** splits
 * the monthly total across categories (editing each budget in place).
 * Both tabs have a Month / Year toggle. Budget: the month judges each category on its monthly
 * budget; the year on its yearly budget (the monthly budget × 12), with its spend month by
 * month. Allocate: the monthly plan, or as a yearly projection (× 12) next to the year's spend;
 * yearly edits are saved monthly (÷ 12).
 * Tab, period, month and year live in the URL so going back returns to the same place.
 */
export default function Budgets() {
  const { currency } = useCurrency()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const today = currentDay()
  const thisMonth = currentMonth()
  const thisYear = Number(thisMonth.slice(0, 4))
  const tab: Tab = params.get('view') === 'allocate' ? 'allocate' : 'budget'
  // `?view=year` was briefly a tab of its own.
  const period: Period =
    params.get('period') === 'year' || params.get('view') === 'year' ? 'year' : 'month'
  const requestedMonth = params.get('month')
  const month =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) && requestedMonth <= thisMonth
      ? requestedMonth
      : thisMonth
  const requestedYear = Number(params.get('year'))
  const year =
    Number.isInteger(requestedYear) && requestedYear > 1999 && requestedYear <= thisYear
      ? requestedYear
      : Number(month.slice(0, 4))

  const budgets = useLiveQuery(() => budgetsRepo.list(), []) ?? []
  const cats = useLiveQuery(() => db.categories.toArray(), []) ?? []
  // Read only what the view needs from the date index: the year or the month, plus the one
  // before it for the Budget tab's comparisons.
  const back = tab === 'budget' ? 1 : 0
  const start = period === 'year' ? `${year - back}-01-01` : `${shiftMonth(month, -back)}-01`
  const end = period === 'year' ? `${year + 1}-01-01` : `${shiftMonth(month, 1)}-01`
  const txs = useLiveQuery(() => transactionsRepo.listByDateRange(start, end), [start, end]) ?? []

  function update(next: Record<string, string>) {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) merged.set(key, value)
    if (merged.get('view') === 'year') merged.set('view', 'budget')
    setParams(merged, { replace: true })
  }
  const editTotal = () => navigate('/money/budgets/edit?total=1')

  const money = (minor: number) => formatShortMinor(minor, currency)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <PageHeader title="Budgets" />
        <button
          type="button"
          onClick={() => navigate('/money/budgets/edit')}
          className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${raised}`}
        >
          <Plus size={14} aria-hidden="true" />
          Add budget
        </button>
      </div>
      <SegmentedControl
        label="Budget view"
        mode="tabs"
        value={tab}
        onChange={(next) => update({ view: next })}
        options={[
          { value: 'budget', label: 'Budget' },
          { value: 'allocate', label: 'Allocate' },
        ]}
      />

      <div className="flex items-center gap-3">
        <PeriodToggle value={period} onChange={(next) => update({ period: next })} />
        <div className="min-w-0 flex-1">
          {period === 'year' ? (
            <PeriodPager
              label={String(year)}
              unit="year"
              onPrev={() => update({ year: String(year - 1) })}
              onNext={() => update({ year: String(year + 1) })}
              canNext={year < thisYear}
            />
          ) : (
            <PeriodPager
              label={formatMonth(month)}
              unit="month"
              onPrev={() => update({ month: shiftMonth(month, -1) })}
              onNext={() => update({ month: shiftMonth(month, 1) })}
              canNext={month < thisMonth}
            />
          )}
        </div>
      </div>

      {tab === 'allocate' ? (
        <BudgetAllocate
          budgets={budgets}
          cats={cats}
          yearly={period === 'year'}
          spend={spendByCategory(txs, period === 'year' ? `${year}-` : month)}
          spendLabel={
            period === 'year'
              ? year === thisYear
                ? 'this year'
                : `in ${year}`
              : month === thisMonth
                ? 'this month'
                : `in ${formatMonth(month, 'short')}`
          }
          currency={currency}
          onEditTotal={editTotal}
        />
      ) : period === 'month' ? (
        renderMonthView()
      ) : (
        renderYearView()
      )}
    </div>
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
        onAddBudget={() => update({ view: 'allocate' })}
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
        onAddBudget={() => update({ view: 'allocate' })}
      />
    )
  }
}
