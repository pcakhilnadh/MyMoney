import type { CSSProperties, MouseEvent } from 'react'
import { ChevronRight, Equal, TrendingDown, TrendingUp } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import type { CurrencyCode } from '@/lib/currency'
import { formatShortMinor } from '@/lib/money'
import type { MonthSpending } from '@/lib/month-spending'

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const BAR_HEIGHT = 26
/** Closer to last month than this share of it counts as the same. */
const SAME_WITHIN = 0.01

const order = (i: number) => ({ '--i': i }) as CSSProperties

function TodayTile({ data, currency }: { data: MonthSpending; currency: CurrencyCode }) {
  const navigate = useNavigate()
  const { today, week, weekday } = data
  const most = Math.max(...week.map((spent) => spent ?? 0), 1)
  const amount = formatShortMinor(today, currency)
  return (
    <button
      type="button"
      aria-label={`Spent today: ${amount}. Open the ledger`}
      className="spend-tile"
      style={order(0)}
      onClick={(event: MouseEvent) => {
        event.stopPropagation()
        navigate('/money/transactions')
      }}
    >
      <span className="spend-tile-label">
        Spent today
        <ChevronRight size={15} />
      </span>
      <span className="money spend-tile-value">{amount}</span>
      {/* This week, Sunday to Saturday. */}
      <span className="spend-week">
        {week.map((spent, day) => (
          <span key={day} data-today={day === weekday || undefined}>
            <i
              data-empty={!spent || undefined}
              data-ahead={spent === null || undefined}
              style={{ ...order(day), height: Math.max(((spent ?? 0) / most) * BAR_HEIGHT, 3) }}
            />
            {DAYS[day]}
          </span>
        ))}
      </span>
    </button>
  )
}

function LastMonthTile({ data, currency }: { data: MonthSpending; currency: CurrencyCode }) {
  const now = new Date()
  const last = new Date(now.getFullYear(), now.getMonth(), 0)
  const day = Math.min(now.getDate(), last.getDate())
  const change = data.spent - data.lastMonth
  const same = Math.abs(change) < data.lastMonth * SAME_WITHIN
  const less = change < 0
  let Icon = less ? TrendingDown : TrendingUp
  let tone = less ? 'text-positive' : 'text-money-out'
  let verdict = `${formatShortMinor(Math.abs(change), currency)} ${less ? 'less' : 'more'}`
  if (same) {
    Icon = Equal
    tone = ''
    verdict = 'The same'
  }
  const most = Math.max(data.spent, data.lastMonth)
  const bars = [
    { month: last, spent: data.lastMonth },
    { month: now, spent: data.spent },
  ]
  const until = `${day} ${last.toLocaleString('en', { month: 'long' })}`
  return (
    <div
      role="group"
      aria-label={`Compared with last month: ${verdict}. ${formatShortMinor(data.lastMonth, currency)} was spent by ${until}`}
      className="spend-tile"
      style={order(1)}
    >
      <span className="spend-tile-label">vs last month</span>
      <span className={`money spend-tile-value ${tone}`}>
        <Icon size={17} strokeWidth={2.4} />
        {verdict}
      </span>
      <span className="spend-months">
        {bars.map(({ month, spent }, i) => (
          <span key={i}>
            {month.toLocaleString('en', { month: 'short' })}
            <i
              className={i === 1 ? tone : ''}
              style={{ ...order(i), width: `${(spent / most) * 100}%` }}
            />
          </span>
        ))}
      </span>
    </div>
  )
}

/** Under Home's headline: today beside the rest of its week, and this month beside the last. */
export function SpendingTiles(props: { data: MonthSpending; currency: CurrencyCode }) {
  const { spent, week, lastMonth } = props.data
  // Nothing to put either figure beside.
  if (spent === 0 && lastMonth === 0 && !week.some(Boolean)) return null
  return (
    <div className="mt-[18px] grid auto-cols-fr grid-flow-col gap-2.5">
      <TodayTile {...props} />
      {lastMonth > 0 && <LastMonthTile {...props} />}
    </div>
  )
}
