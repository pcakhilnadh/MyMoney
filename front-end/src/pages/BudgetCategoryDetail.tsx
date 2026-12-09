import { Pencil } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, XAxis } from 'recharts'
import { BudgetBar } from '@/components/BudgetBar'
import { MetalBadge, MetalCard } from '@/components/kit'
import { PeriodPager } from '@/components/PeriodPager'
import { TransactionList } from '@/components/TransactionList'
import { compareNewestFirst, txDay } from '@/lib/transaction-time'
import { budgetsRepo, categoriesRepo, transactionsRepo } from '@/db/repos'
import type { CategoryType, Transaction } from '@/db/types'
import { findBudgetFor } from '@/lib/budget'
import { monthEnd, monthGrid, monthsSoFar, netSpend, yearElapsed } from '@/lib/budget-periods'
import { BAR_TONES, TEXT_TONES } from '@/lib/budget-tones'
import { formatShortMinor } from '@/lib/money'
import { formatMonth } from '@/lib/months'
import { currentDay, currentMonth } from '@/lib/summary'
import { useCurrency } from '@/money/CurrencyContext'
import { BackButton } from '@/nav/BackButton'

/** What a category's transactions add up to: net spend, money received, or money moved. */
const AMOUNT_OF: Record<CategoryType, (t: Transaction) => number> = {
  expense: netSpend,
  income: (t) => (t.transaction_type === 'income' ? t.amount_minor : 0),
  transfer: (t) => (t.transaction_type === 'transfer' ? t.amount_minor : 0),
}
const VERB: Record<CategoryType, string> = {
  expense: 'Spent',
  income: 'Received',
  transfer: 'Moved',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const sectionTitle = 'text-[11px] font-semibold tracking-[0.18em] text-white/60 uppercase'
const raised =
  'bg-gradient-to-br from-[#2a3260] to-[#1a2147] shadow-[3px_3px_8px_rgba(0,0,0,0.5),-1px_-1px_4px_rgba(148,176,255,0.1),inset_0_1px_0_rgba(255,255,255,0.1)] transition-[transform,box-shadow] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'

/** One figure in the overview: a budget, or spend with a bar against its budget. */
function Figure({
  label,
  value,
  spent,
  limit,
  marker,
  money,
  barLabel,
}: {
  label: string
  /** null: no budget set. */
  value: string | null
  spent?: number
  limit?: number | null
  marker?: number
  money?: (minor: number) => string
  barLabel?: string
}) {
  const hasBar = spent !== undefined && limit != null && limit > 0 && money
  const left = hasBar ? limit - spent : 0
  return (
    <div className="min-w-0 rounded-xl bg-white/[0.035] px-3 py-2.5">
      <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
      <dd
        className={`money mt-0.5 truncate text-lg leading-tight font-semibold ${value === null ? 'text-muted-foreground' : ''}`}
      >
        {value ?? 'Not set'}
      </dd>
      {hasBar && (
        <dd className="mt-2 space-y-1">
          <BudgetBar spent={spent} limit={limit} marker={marker} label={barLabel ?? label} />
          <p
            className="money truncate text-[11px] font-medium"
            style={{ color: left < 0 ? TEXT_TONES.over : undefined }}
          >
            {left < 0 ? (
              `${money(-left)} over`
            ) : (
              <span className="text-muted-foreground">{money(left)} left</span>
            )}
          </p>
        </dd>
      )}
    </div>
  )
}

/**
 * One category over a year: judged on its yearly budget (the monthly budget × 12), spend
 * month by month, and the transactions behind any month you pick.
 * `?year=` picks the year and `?month=YYYY-MM` the month whose transactions are listed.
 */
export default function BudgetCategoryDetail() {
  const { currency } = useCurrency()
  const { categoryId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  // Opened from Budgets, or from Settings › Categories (/money/categories/:id).
  const home = useLocation().pathname.startsWith('/money/categories/')
    ? '/money/settings/categories'
    : '/money/budgets'
  const today = currentDay()
  const thisMonth = currentMonth()
  const thisYear = Number(thisMonth.slice(0, 4))
  const requestedMonth = params.get('month')
  const validMonth =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) && requestedMonth <= thisMonth
      ? requestedMonth
      : null
  const requestedYear = Number(params.get('year'))
  const year =
    Number.isInteger(requestedYear) && requestedYear > 1999 && requestedYear <= thisYear
      ? requestedYear
      : validMonth
        ? Number(validMonth.slice(0, 4))
        : thisYear

  const category = useLiveQuery(() => categoriesRepo.get(categoryId), [categoryId])
  const budgets = useLiveQuery(() => budgetsRepo.list(), [])
  const kind: CategoryType = category?.transaction_type ?? 'expense'
  const amountOf = AMOUNT_OF[kind]
  const budget =
    budgets && category && kind === 'expense'
      ? findBudgetFor(budgets, categoryId, category.name)
      : undefined
  const start = `${year}-01-01`
  const end = `${year + 1}-01-01`
  const txs = useLiveQuery(
    () =>
      transactionsRepo
        .listByDateRange(start, end)
        .then((rows) => rows.filter((t) => t.category_id === categoryId && amountOf(t) !== 0)),
    [start, end, categoryId, kind],
  )

  if (category === undefined || budgets === undefined || txs === undefined)
    return (
      <div className="space-y-4">
        <BackButton fallback={home} />
        <p className="text-muted-foreground">Loading category…</p>
      </div>
    )
  if (!category)
    return (
      <div className="space-y-4">
        <BackButton fallback={home} />
        <p className="text-muted-foreground">Category not found.</p>
      </div>
    )

  const money = (minor: number) => formatShortMinor(minor, currency)
  const isExpense = kind === 'expense'
  const verb = VERB[kind]
  const months = (monthGrid(txs, year, amountOf).get(categoryId) ?? Array(12).fill(0)).map(
    (v: number) => Math.max(v, 0),
  )
  const judged = monthsSoFar(year, today)
  const lastSpent = months.reduce((last: number, v: number, i: number) => (v > 0 ? i : last), -1)
  const selected =
    validMonth && validMonth.startsWith(`${year}-`)
      ? validMonth
      : year === thisYear
        ? thisMonth
        : `${year}-${String((lastSpent >= 0 ? lastSpent : 11) + 1).padStart(2, '0')}`
  // The overview follows the selected month: that month, and the year up to the end of it.
  const selectedIndex = Number(selected.slice(5, 7)) - 1
  const yearToSelected = months
    .slice(0, selectedIndex + 1)
    .reduce((s: number, v: number) => s + v, 0)
  const asOf = selected === thisMonth ? today : monthEnd(selected)
  const wholeYearSoFar = selected === thisMonth || selectedIndex === 11
  // The yearly budget is the monthly budget × 12; the year is judged on it.
  const monthly = budget?.amount_minor ?? null
  const annual = monthly === null ? null : monthly * 12
  const monthTxs = txs
    .filter((t) => txDay(t.transaction_date).startsWith(selected))
    .sort(compareNewestFirst)
  const monthTotal = monthTxs.reduce((s, t) => s + amountOf(t), 0)
  const monthsCounted = year === thisYear ? judged : 12
  const average =
    monthsCounted > 0
      ? Math.round(months.slice(0, monthsCounted).reduce((s, v) => s + v, 0) / monthsCounted)
      : 0
  const biggest = months.reduce((best, v, i) => (v > months[best] ? i : best), 0)
  const chart = months.map((value: number, i: number) => ({ name: MONTHS[i], value, i }))

  function update(next: Record<string, string>) {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) merged.set(key, value)
    setParams(merged, { replace: true })
  }
  const pick = (i: number) => {
    if (i < judged) update({ month: `${year}-${String(i + 1).padStart(2, '0')}` })
  }
  const changeYear = (next: number) => {
    const merged = new URLSearchParams(params)
    merged.set('year', String(next))
    merged.delete('month')
    setParams(merged, { replace: true })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <BackButton fallback={home} />
        <Link
          to="edit"
          className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${raised}`}
        >
          <Pencil size={12} aria-hidden="true" />
          Edit category
        </Link>
      </div>
      <header className="flex items-center gap-3">
        <MetalBadge label={category.name} />
        <div className="min-w-0">
          <h1 className="truncate text-xl leading-tight font-semibold tracking-tight">
            {category.name}
          </h1>
          {category.is_hidden && <p className="mt-0.5 text-xs text-muted-foreground">Hidden</p>}
        </div>
      </header>

      {/* One card for the year: the switcher at the top drives everything inside it. */}
      <MetalCard className="p-4">
        <div className="space-y-5">
          <PeriodPager
            label={String(year)}
            unit="year"
            onPrev={() => changeYear(year - 1)}
            onNext={() => changeYear(year + 1)}
            canNext={year < thisYear}
          />

          <section aria-label="Overview" className="space-y-3">
            <h2 className={sectionTitle}>
              Overview · {formatMonth(selected, 'short')} {year}
            </h2>
            <dl className="grid grid-cols-2 gap-2.5">
              {isExpense ? (
                <>
                  <Figure label="Monthly budget" value={monthly === null ? null : money(monthly)} />
                  <Figure label="Yearly budget" value={annual === null ? null : money(annual)} />
                </>
              ) : (
                <>
                  <Figure label="Monthly average" value={money(average)} />
                  <Figure
                    label="Biggest month"
                    value={
                      months[biggest] > 0
                        ? `${MONTHS[biggest]} · ${money(months[biggest])}`
                        : money(0)
                    }
                  />
                </>
              )}
              <Figure
                label={`${verb} in ${formatMonth(selected, 'short')}`}
                value={money(monthTotal)}
                spent={isExpense ? monthTotal : undefined}
                limit={monthly}
                money={money}
                barLabel={`${category.name} monthly budget used`}
              />
              <Figure
                label={
                  wholeYearSoFar
                    ? `${verb} in ${year}`
                    : `${verb} in ${year} by ${formatMonth(selected, 'short')}`
                }
                value={money(yearToSelected)}
                spent={isExpense ? yearToSelected : undefined}
                limit={annual}
                marker={yearElapsed(year, asOf)}
                money={money}
                barLabel={`${category.name} yearly budget used`}
              />
            </dl>
          </section>

          <section aria-label="Month by month" className="space-y-3 border-t border-white/10 pt-4">
            <h2 className={sectionTitle}>Month by month</h2>
            <div
              role="img"
              aria-label={`${category.name} ${isExpense ? 'spending' : kind} by month in ${year}`}
              className="[&_.recharts-surface]:outline-none"
            >
              <ResponsiveContainer width="100%" height={150}>
                <BarChart data={chart} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    tick={{ fill: '#8e8ea0', fontSize: 10 }}
                    tickFormatter={(v: string) => v.slice(0, 1)}
                  />
                  {monthly !== null && monthly > 0 && (
                    <ReferenceLine
                      y={monthly}
                      stroke="rgba(230,200,121,0.6)"
                      strokeDasharray="4 4"
                    />
                  )}
                  <Bar
                    dataKey="value"
                    maxBarSize={18}
                    radius={[3, 3, 0, 0]}
                    onClick={(entry: { payload?: { i: number } }) =>
                      entry.payload && pick(entry.payload.i)
                    }
                    cursor="pointer"
                  >
                    {chart.map((d) => {
                      const isSelected = selected === `${year}-${String(d.i + 1).padStart(2, '0')}`
                      const over = monthly !== null && d.value > monthly
                      return (
                        <Cell
                          key={d.i}
                          fill={
                            over ? BAR_TONES.over : isSelected ? 'var(--primary)' : BAR_TONES.ok
                          }
                          fillOpacity={isSelected ? 1 : 0.7}
                        />
                      )
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            {monthly !== null && (
              <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground/80">
                <span aria-hidden="true" className="w-4 border-t border-dashed border-[#e6c879]" />
                {money(monthly)} / month
              </p>
            )}
            <div role="group" aria-label="Months" className="grid grid-cols-4 gap-1.5">
              {months.map((value: number, i: number) => {
                const key = `${year}-${String(i + 1).padStart(2, '0')}`
                const isSelected = key === selected
                const over = monthly !== null && value > monthly
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={i >= judged}
                    aria-pressed={isSelected}
                    aria-label={`${formatMonth(key)}: ${money(value)}`}
                    onClick={() => pick(i)}
                    className={`rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-35 ${
                      isSelected
                        ? 'bg-primary/20 ring-1 ring-primary/60'
                        : 'bg-white/[0.04] hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="block text-[10px] text-muted-foreground">{MONTHS[i]}</span>
                    <span
                      className="money block truncate text-xs font-semibold"
                      style={{ color: over ? TEXT_TONES.over : undefined }}
                    >
                      {i < judged ? money(value) : '—'}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <section aria-label="Transactions" className="space-y-3 border-t border-white/10 pt-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className={sectionTitle}>{formatMonth(selected)}</h2>
              <p className="text-xs text-muted-foreground">
                <span className="money font-semibold text-foreground">{money(monthTotal)}</span> ·{' '}
                {monthTxs.length} transaction{monthTxs.length === 1 ? '' : 's'}
              </p>
            </div>
            {monthTxs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {isExpense
                  ? `Nothing spent in ${category.name} in ${formatMonth(selected)}.`
                  : `No ${kind} in ${category.name} in ${formatMonth(selected)}.`}
              </p>
            ) : (
              <TransactionList transactions={monthTxs} />
            )}
          </section>
        </div>
      </MetalCard>
    </div>
  )
}
