import { Page } from '@/components/Page'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Receipt } from 'lucide-react'
import { FilterMenu } from '@/components/FilterMenu'
import { LedgerSearch } from '@/components/LedgerSearch'
import { LedgerSummary } from '@/components/LedgerSummary'
import { MonthSwitcher } from '@/components/MonthSwitcher'
import { TransactionList } from '@/components/TransactionList'
import { budgetsRepo, transactionsRepo } from '@/db/repos'
import type { Transaction, TransactionType } from '@/db/types'
import { findTotalBudget } from '@/lib/budget'
import { formatCompactMinor, formatMinor } from '@/lib/money'
import { formatMonth, monthKey, shiftMonth } from '@/lib/months'
import { matchesSearch } from '@/lib/transaction-search'
import { useCurrency } from '@/money/CurrencyContext'
import { ReviewBanner } from '@/review/ReviewBanner'

const FILTERS = ['All', 'Personal', 'Groups'] as const

export default function Transactions() {
  const { currency } = useCurrency()
  const navigate = useNavigate()
  const [currentMonth] = useState(() => monthKey(new Date()))
  // The month, filter and search live in the address, so coming back from a transaction (or
  // reloading) keeps them. The current month and "All" are left out of it.
  const [params, setParams] = useSearchParams()
  const requestedMonth = params.get('month')
  const selectedMonth =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) && requestedMonth <= currentMonth
      ? requestedMonth
      : currentMonth
  const filter = FILTERS.find((option) => option.toLowerCase() === params.get('filter')) ?? 'All'
  // Two changes can come before the next render, and the second must keep the first.
  const latest = useRef(params)
  useEffect(() => {
    latest.current = params
  }, [params])
  const update = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(latest.current)
      for (const [key, value] of Object.entries(changes)) {
        if (value === null) next.delete(key)
        else next.set(key, value)
      }
      latest.current = next
      setParams(next, { replace: true })
    },
    [setParams],
  )
  const setSelectedMonth = (month: string) =>
    update({ month: month === currentMonth ? null : month, everywhere: null })
  const setFilter = (next: (typeof FILTERS)[number]) =>
    update({ filter: next === 'All' ? null : next.toLowerCase() })
  const savedQuery = params.get('q') ?? ''
  const [query, setQuery] = useState(savedQuery)
  const [seenQuery, setSeenQuery] = useState(savedQuery)
  if (seenQuery !== savedQuery) {
    setSeenQuery(savedQuery)
    setQuery(savedQuery)
  }
  // Once typing pauses: browsers refuse an address that changes with every letter.
  useEffect(() => {
    if (query === savedQuery) return
    const timer = setTimeout(
      () => update(query ? { q: query } : { q: null, everywhere: null }),
      300,
    )
    return () => clearTimeout(timer)
  }, [query, savedQuery, update])
  const searching = query.trim() !== ''
  const everywhere = searching && params.has('everywhere')
  const startDate = `${selectedMonth}-01`
  const endDate = `${shiftMonth(selectedMonth, 1)}-01`
  const loaded = useLiveQuery(
    () => transactionsRepo.listByDateRange(startDate, endDate),
    [startDate, endDate],
  )
  const everything = useLiveQuery(
    () => (searching ? transactionsRepo.listByDateRange('1900-01-01', '2200-01-01') : []),
    [searching],
  )
  const inFilter = (transaction: Transaction) =>
    filter === 'All' ||
    (filter === 'Personal'
      ? transaction.context === 'personal'
      : transaction.context !== 'personal')
  const shown = (loaded ?? []).filter(inFilter)
  const foundHere = searching ? shown.filter((item) => matchesSearch(item, query)) : shown
  const foundAnywhere = (everything ?? []).filter(
    (item) => inFilter(item) && matchesSearch(item, query),
  )
  const elsewhere = Math.max(0, foundAnywhere.length - foundHere.length)
  const listed = everywhere ? foundAnywhere : foundHere
  const foundSpend = listed.reduce(
    (sum, item) => sum + (item.transaction_type === 'expense' ? item.amount_minor : 0),
    0,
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
  const budget = findTotalBudget(budgets)?.amount_minor ?? null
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
          partial={filter !== 'All'}
          currency={currency}
        />
      }
    >
      <LedgerSearch
        query={query}
        onChange={setQuery}
        row={(searchKey) => (
          <MonthSwitcher
            value={selectedMonth}
            max={currentMonth}
            prev={shiftMonth(selectedMonth, -1)}
            next={shiftMonth(selectedMonth, 1)}
            onChange={setSelectedMonth}
            trailing={
              <>
                <FilterMenu
                  label="Filter transactions"
                  options={FILTERS}
                  value={filter}
                  onChange={setFilter}
                />
                {searchKey}
              </>
            }
          />
        )}
      >
        {searching && loaded && everything && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 px-1 pt-2 text-[13px] text-muted-foreground">
            <p role="status" className="py-1">
              <b className="font-semibold text-foreground">{listed.length} found</b>{' '}
              {everywhere ? 'in all months' : `in ${monthLabel}`}
              {/* The box covers the filter. */}
              {filter !== 'All' && ` · ${filter}`}
              {foundSpend > 0 && ` · ${formatMinor(foundSpend, currency)} spent`}
            </p>
            {(everywhere || elsewhere > 0) && (
              <button
                type="button"
                onClick={() => update({ everywhere: everywhere ? null : '1' })}
                className="min-h-9 font-semibold text-primary"
              >
                {everywhere ? 'This month only' : `${elsewhere} more in other months`}
              </button>
            )}
          </div>
        )}
      </LedgerSearch>
      {!searching && <ReviewBanner />}

      {!loaded && <p className="py-10 text-center text-muted-foreground">Loading transactions…</p>}
      {loaded && !searching && shown.length === 0 && (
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
      {listed.length > 0 && <TransactionList transactions={listed} years={everywhere} />}
    </Page>
  )
}
