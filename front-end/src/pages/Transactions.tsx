import { Page } from '@/components/Page'
import { useState } from 'react'
import type { ComponentType } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowDownLeft, ArrowLeftRight, Plus, Receipt } from 'lucide-react'
import { FilterMenu } from '@/components/FilterMenu'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { TransactionList } from '@/components/TransactionList'
import { transactionsRepo } from '@/db/repos'
import type { TransactionType } from '@/db/types'
import { formatCompactMinor, formatMinor } from '@/lib/money'
import { formatMonth, monthKey, shiftMonth } from '@/lib/months'
import { useCurrency } from '@/money/CurrencyContext'
import { ReviewBanner } from '@/review/ReviewBanner'

const FILTERS = ['All', 'Personal', 'Groups'] as const

function SummaryStat({
  label,
  amount,
  color,
  Icon,
}: {
  label: string
  amount: number
  color: string
  Icon: ComponentType<{ size?: number; strokeWidth?: number }>
}) {
  const { currency } = useCurrency()
  const empty = amount === 0

  return (
    <div
      role="group"
      aria-label={`${label}: ${formatMinor(amount, currency)}`}
      title={formatMinor(amount, currency)}
      className="min-w-0"
    >
      <p className="flex items-center justify-end gap-1 text-[12px] text-white/70">
        <Icon size={12} strokeWidth={2.4} />
        {label}
      </p>
      <p
        className={`money mt-0.5 text-[16px] leading-tight font-semibold ${empty ? 'text-white/60' : color}`}
      >
        {formatCompactMinor(amount, currency)}
      </p>
    </div>
  )
}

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
  const isNetRefund = netSpend < 0

  const spentLabel = isNetRefund ? 'Refunded' : 'Spent'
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
        <div className="space-y-4">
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
          <div
            role="group"
            aria-label="Monthly transaction summary"
            className="flex flex-wrap items-end justify-between gap-x-3 gap-y-3"
          >
            <div>
              <p className="text-[13px] text-white/70">{spentLabel}</p>
              <p className="money mt-0.5 text-[clamp(29px,8.6vw,36px)] leading-none font-bold tracking-[-0.035em]">
                {formatMinor(Math.abs(netSpend), currency).replace(/\.00$/, '')}
              </p>
            </div>
            <div className="flex gap-4 text-right">
              <SummaryStat
                label="Income"
                amount={totals.income}
                color="text-positive"
                Icon={ArrowDownLeft}
              />
              <SummaryStat
                label="Transfers"
                amount={totals.transfer}
                color="text-white"
                Icon={ArrowLeftRight}
              />
            </div>
          </div>
        </div>
      }
    >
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
