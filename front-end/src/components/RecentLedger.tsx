import type { CSSProperties } from 'react'
import { txDay } from '@/lib/transaction-time'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { BIG_AMOUNT_MINOR, TYPE_STYLE } from '@/components/TransactionList'
import { db } from '@/db/db'
import { transactionsRepo } from '@/db/repos'
import { categoryColor, categoryIcon } from '@/lib/category-icon'
import { formatMinor } from '@/lib/money'
import { useCurrency } from '@/money/CurrencyContext'

const LIMIT = 5

function dayLabel(date: string, now: Date) {
  const day = new Date(`${txDay(date)}T12:00:00`)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12)
  const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return day.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

/** The last few ledger entries on Home, with a shortcut to the full ledger. */
export function RecentLedger() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { currency } = useCurrency()
  const recent = useLiveQuery(async () => (await transactionsRepo.listByDate()).slice(0, LIMIT), [])
  const cats = useLiveQuery(() => db.categories.toArray(), []) ?? []
  if (!recent) return null
  const categoryName = new Map(cats.map((c) => [c.id, c.name]))
  const now = new Date()

  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <h2 className="label">Recent</h2>
        <Link
          to="/money/transactions"
          aria-label="View all transactions"
          className="flex min-h-9 items-center text-[13px] font-semibold text-primary"
        >
          View all
        </Link>
      </div>

      {recent.length === 0 ? (
        <p className="py-3 text-[13px] text-muted-foreground">
          No transactions yet. Tap + to add your first one.
        </p>
      ) : (
        <ul>
          {recent.map((transaction) => {
            const kind = TYPE_STYLE[transaction.transaction_type]
            const category = categoryName.get(transaction.category_id ?? '')
            const CategoryIcon = categoryIcon(category, transaction.transaction_type)
            return (
              <li key={transaction.id} className="border-b border-white/[0.06] last:border-b-0">
                <button
                  type="button"
                  aria-label={`${kind.label}: ${transaction.title}, ${formatMinor(transaction.amount_minor, currency)}`}
                  onClick={() => navigate('/money/transactions', { state: { from: pathname } })}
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
                      {[category, dayLabel(transaction.transaction_date, now)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span
                    className={`money shrink-0 text-[15px] font-semibold ${transaction.transaction_type === 'expense' ? (transaction.amount_minor >= BIG_AMOUNT_MINOR ? 'text-white' : '') : kind.color}`}
                  >
                    {kind.prefix}
                    {formatMinor(transaction.amount_minor, currency)}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
