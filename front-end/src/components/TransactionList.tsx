import type { CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CornerUpLeft } from 'lucide-react'
import { db } from '@/db/db'
import type { Transaction } from '@/db/types'
import { formatCompactMinor, formatMinor } from '@/lib/money'
import { categoryColor, categoryIcon } from '@/lib/category-icon'
import { txDay } from '@/lib/transaction-time'
import { useCurrency } from '@/money/CurrencyContext'

/** From here an expense stands out in a list. */
export const BIG_AMOUNT_MINOR = 100_000

export const TYPE_STYLE = {
  expense: {
    label: 'Expense',
    Icon: ArrowUpRight,
    color: 'text-money-out',
    surface: 'bg-money-out/10',
    prefix: '−',
  },
  income: {
    label: 'Income',
    Icon: ArrowDownLeft,
    color: 'text-positive',
    surface: 'bg-positive/10',
    prefix: '+',
  },
  refund: {
    label: 'Refund',
    Icon: CornerUpLeft,
    color: 'text-positive',
    surface: 'bg-positive/10',
    prefix: '+',
  },
  transfer: {
    label: 'Transfer',
    Icon: ArrowLeftRight,
    color: 'text-money-moved',
    surface: 'bg-money-moved/10',
    prefix: '',
  },
} as const

export function TransactionList({ transactions }: { transactions: Transaction[] }) {
  const navigate = useNavigate()
  const { currency } = useCurrency()
  const categories = useLiveQuery(() => db.categories.toArray(), [])
  const names = new Map((categories ?? []).map((c) => [c.id, c.name]))
  const days = new Map<string, Transaction[]>()
  for (const transaction of transactions) {
    const day = txDay(transaction.transaction_date)
    const dayTransactions = days.get(day)
    if (dayTransactions) dayTransactions.push(transaction)
    else days.set(day, [transaction])
  }

  return (
    <div className="space-y-4">
      {[...days].map(([day, dayTransactions]) => {
        const totals = dayTransactions.reduce(
          (sum, transaction) => {
            sum[transaction.transaction_type] += transaction.amount_minor
            return sum
          },
          { expense: 0, income: 0, refund: 0, transfer: 0 },
        )
        const netSpend = totals.expense - totals.refund
        const netSpendLabel = netSpend < 0 ? 'Net refund' : 'Net spend'
        const NetSpendIcon = netSpend < 0 ? CornerUpLeft : ArrowUpRight
        const netSpendColor = netSpend < 0 ? 'text-positive' : 'text-money-out'
        const netSpendAmount = Math.abs(netSpend)
        const formattedDay = new Date(day + 'T12:00:00').toLocaleDateString('en-IN', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        })

        return (
          <section key={day} className="space-y-1.5">
            <h2 className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
              <span className="text-sm font-semibold">{formattedDay}</span>
              <span
                role="group"
                aria-label={`Daily totals for ${formattedDay}`}
                className="ml-auto flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1"
              >
                {netSpendAmount > 0 && (
                  <span
                    aria-label={`${netSpendLabel}: ${formatMinor(netSpendAmount, currency)}`}
                    title={`${netSpendLabel}: ${formatMinor(netSpendAmount, currency)}`}
                    className={`inline-flex items-center gap-1 text-xs font-medium ${netSpendColor}`}
                  >
                    <NetSpendIcon aria-hidden="true" size={13} strokeWidth={2.2} />
                    {formatCompactMinor(netSpendAmount, currency)}
                  </span>
                )}
                {totals.income > 0 && (
                  <span
                    aria-label={`Income: ${formatMinor(totals.income, currency)}`}
                    title={`Income: ${formatMinor(totals.income, currency)}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-positive"
                  >
                    <ArrowDownLeft aria-hidden="true" size={13} strokeWidth={2.2} />
                    {formatCompactMinor(totals.income, currency)}
                  </span>
                )}
                {totals.transfer > 0 && (
                  <span
                    aria-label={`Transfers: ${formatMinor(totals.transfer, currency)}`}
                    title={`Transfers: ${formatMinor(totals.transfer, currency)}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-money-moved"
                  >
                    <ArrowLeftRight aria-hidden="true" size={13} strokeWidth={2.2} />
                    {formatCompactMinor(totals.transfer, currency)}
                  </span>
                )}
              </span>
            </h2>
            <div>
              {dayTransactions.map((transaction) => {
                const kind = TYPE_STYLE[transaction.transaction_type]
                const category = names.get(transaction.category_id ?? '')
                const CategoryIcon = categoryIcon(category, transaction.transaction_type)
                return (
                  <button
                    key={transaction.id}
                    type="button"
                    // Back from the transaction lands on this row.
                    data-return-id={transaction.id}
                    aria-label={`${kind.label}: ${transaction.title}, ${formatMinor(transaction.amount_minor, currency)}`}
                    onClick={() => navigate(`/money/transactions/${transaction.id}`)}
                    className="page-row"
                  >
                    <span
                      aria-hidden="true"
                      className="page-tile"
                      style={
                        {
                          '--tile': categoryColor(category, transaction.transaction_type),
                        } as CSSProperties
                      }
                    >
                      <CategoryIcon size={19} strokeWidth={1.9} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">
                        {transaction.title}
                      </span>
                      <span className="block truncate text-[12.5px] text-muted-foreground">
                        {category ?? kind.label}
                      </span>
                    </span>
                    <span
                      className={`money shrink-0 text-[15px] font-semibold ${transaction.transaction_type === 'expense' ? (transaction.amount_minor >= BIG_AMOUNT_MINOR ? 'text-white' : '') : kind.color}`}
                    >
                      {kind.prefix}
                      {formatMinor(transaction.amount_minor, currency)}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}
