import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CornerUpLeft } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { BudgetSplitBar } from '@/components/BudgetSplitBar'
import type { CurrencyCode } from '@/lib/currency'
import { formatMinor, formatShortMinor } from '@/lib/money'

function Tile({
  label,
  amount,
  color,
  Icon,
  currency,
}: {
  label: string
  amount: number
  color: string
  Icon: LucideIcon
  currency: CurrencyCode
}) {
  return (
    <div
      role="group"
      aria-label={`${label}: ${formatMinor(amount, currency)}`}
      title={formatMinor(amount, currency)}
      className="flex min-w-0 items-center gap-2.5 rounded-[14px] px-3 py-2"
      style={{ color, background: `color-mix(in srgb, ${color} 11%, transparent)` }}
    >
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-[10px]"
        style={{ background: `color-mix(in srgb, ${color} 17%, transparent)` }}
      >
        <Icon size={16} strokeWidth={2.4} />
      </span>
      <div className="min-w-0">
        <p className="text-[12.5px] leading-tight text-muted-foreground">{label}</p>
        <p className="money truncate text-[17px] leading-tight font-semibold">
          {formatShortMinor(amount, currency)}
        </p>
      </div>
    </div>
  )
}

/** The ledger's totals. Money out, in and moved each have their own colour, as in the list. */
export function LedgerSummary({
  netSpend,
  income,
  transfers,
  budget,
  partial,
  currency,
}: {
  /** Expenses minus refunds; below zero when more came back than went out. */
  netSpend: number
  income: number
  transfers: number
  /** The monthly budget. Every month shows it, so the page keeps its height between months. */
  budget: number | null
  /** These totals are a part of the month's, so they can't be over or within the budget. */
  partial: boolean
  currency: CurrencyCode
}) {
  const refunded = netSpend < 0
  const Icon = refunded ? CornerUpLeft : ArrowUpRight
  const spent = Math.max(netSpend, 0)
  const over = budget !== null && spent > budget
  let status = ''
  if (budget !== null && partial)
    status = `${budget > 0 ? Math.round((spent / budget) * 100) : 100}% of budget`
  else if (budget !== null)
    status = `${formatShortMinor(Math.abs(budget - spent), currency)} ${over ? 'over budget' : 'left'}`
  return (
    <div role="group" aria-label="Monthly transaction summary">
      <div className={`text-[13px] leading-5 ${refunded ? 'text-positive' : 'text-money-out'}`}>
        <div className="flex items-center justify-between gap-3 whitespace-nowrap">
          <p className="flex items-center gap-1">
            <Icon size={15} strokeWidth={2.4} aria-hidden="true" />
            {refunded ? 'Refunded' : 'Spent'}
          </p>
          {budget !== null && (
            <p
              className={`money font-semibold ${over && !partial ? 'text-over' : 'text-muted-foreground'}`}
            >
              {status}
            </p>
          )}
        </div>
        <p className="money mt-0.5 truncate text-[clamp(30px,9vw,38px)] leading-[1.1] font-bold tracking-[-0.035em]">
          {formatMinor(Math.abs(netSpend), currency).replace(/\.00$/, '')}
        </p>
      </div>
      {budget !== null && (
        <BudgetSplitBar
          spent={spent}
          budget={budget}
          color="var(--money-out)"
          className="mt-3 h-1.5"
        />
      )}
      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <Tile
          label="Income"
          amount={income}
          color="var(--positive)"
          Icon={ArrowDownLeft}
          currency={currency}
        />
        <Tile
          label="Transfers"
          amount={transfers}
          color="var(--money-moved)"
          Icon={ArrowLeftRight}
          currency={currency}
        />
      </div>
    </div>
  )
}
