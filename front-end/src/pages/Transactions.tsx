import { Page } from '@/components/Page'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Receipt } from 'lucide-react'
import { FilterMenu } from '@/components/FilterMenu'
import { LedgerSummary } from '@/components/LedgerSummary'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { TransactionList } from '@/components/TransactionList'
import { budgetsRepo, transactionsRepo } from '@/db/repos'
import type { TransactionType } from '@/db/types'
import { findTotalBudget } from '@/lib/budget'
import { formatCompactMinor } from '@/lib/money'
import { formatMonth, monthKey, shiftMonth } from '@/lib/months'
import { useCurrency } from '@/money/CurrencyContext'
import { ReviewBanner } from '@/review/ReviewBanner'

const FILTERS = ['All', 'Personal', 'Groups'] as const

export default function Transactions() {
  const { currency } = useCurrency()
  const navigate = useNavigate()
  const [currentMonth] = useState(() => monthKey(new Date()))
  // The month and filter live in the address, so coming back from a transaction (or
  // reloading) keeps them. The current month and "All" are left out of it.
  const [params, setParams] = useSearchParams()
  const requestedMonth = params.get('month')
  const selectedMonth =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) && requestedMonth <= currentMonth
      ? requestedMonth
      : currentMonth
  const filter = FILTERS.find((option) => option.toLowerCase() === params.get('filter')) ?? 'All'
  const update = (key: string, value: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value === null) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true },
    )
  const setSelectedMonth = (month: string) => update('month', month === currentMonth ? null : month)
  const setFilter = (next: (typeof FILTERS)[number]) =>
    update('filter', next === 'All' ? null : next.toLowerCase())
  const startDate = `${selectedMonth}-01`
  const endDate = `${shiftMonth(selectedMonth, 1)}-01`
  const loaded = useLiveQuery(
    () => transactionsRepo.listByDateRange(startDate, endDate),
    [startDate, endDate],
  )
  const shown = (loaded ?? []).filter(
    (transaction) =>
      filter === 'All' ||
      (filter === 'Personal'
        ? transaction.context === 'personal'
        : transaction.context !== 'personal'),
  )
  const monthLabel = formatMonth(selectedMonth)
  const totals = shown.reduce<Record<TransactionType, number>>(
    (sum, transaction) => {
      sum[transaction.transaction_type] += transaction.amount_minor
      return sum
    },
    { expense: 0, income: 0, refund: 0, transfer: 0 },
  )
  const netSpend = totals.expense - totals.refund
  const spentLabel = netSpend < 0 ? 'Refunded' : 'Spent'
  const budgets = useLiveQuery(() => budgetsRepo.list(), []) ?? []
  // The budget is for all of this month's spending, so not for a part of it or another month.
  const budget =
    filter === 'All' && selectedMonth === currentMonth
      ? (findTotalBudget(budgets)?.amount_minor ?? null)
      : null
  return (
    <Page
      title="Transactions"
      subtitle={`${shown.length} in ${monthLabel}`}
      scrolledSubtitle={`${spentLabel} ${formatCompactMinor(Math.abs(netSpend), currency)}`}
      actions={
        <button
          type="button"
          aria-label="Add transaction"
          onClick={() => navigate('/money/expenses/new')}
          className="page-key"
        >
          <Plus size={21} strokeWidth={2.2} />
        </button>
      }
      summary={
        <LedgerSummary
          netSpend={netSpend}
          income={totals.income}
          transfers={totals.transfer}
          budget={budget}
          currency={currency}
        />
      }
    >
      <MonthSwitcher
        value={selectedMonth}
        max={currentMonth}
        prev={shiftMonth(selectedMonth, -1)}
        next={shiftMonth(selectedMonth, 1)}
        onChange={setSelectedMonth}
        trailing={
          <FilterMenu
            label="Filter transactions"
            options={FILTERS}
            value={filter}
            onChange={setFilter}
          />
        }
      />
      <ReviewBanner />

      {!loaded && <p className="py-10 text-center text-muted-foreground">Loading transactions…</p>}
      {loaded && shown.length === 0 && (
        <div className="flex flex-col items-center gap-3 py-10 text-center">
          <span
            aria-hidden="true"
            className="flex size-14 items-center justify-center rounded-full bg-muted/50 text-muted-foreground"
          >
            <Receipt size={26} />
          </span>
          <p className="font-medium">
            No {filter === 'All' ? '' : `${filter.toLowerCase()} `}transactions in {monthLabel}
          </p>
          {selectedMonth === currentMonth && filter === 'All' && (
            <button
              type="button"
              onClick={() => navigate('/money/expenses/new')}
              className="text-sm font-medium text-primary"
            >
              Add your first one
            </button>
          )}
        </div>
      )}
      {shown.length > 0 && <TransactionList transactions={shown} />}
    </Page>
  )
}
