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
  currency,
}: {
  /** Expenses minus refunds; below zero when more came back than went out. */
  netSpend: number
  income: number
  transfers: number
  /** The month's budget, when these totals can be held against it. */
  budget: number | null
  currency: CurrencyCode
}) {
  const refunded = netSpend < 0
  const Icon = refunded ? CornerUpLeft : ArrowUpRight
  const spent = Math.max(netSpend, 0)
  const over = budget !== null && spent > budget
  return (
    <div role="group" aria-label="Monthly transaction summary">
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <div className={refunded ? 'text-positive' : 'text-money-out'}>
          <p className="flex items-center gap-1 text-[13px]">
            <Icon size={15} strokeWidth={2.4} aria-hidden="true" />
            {refunded ? 'Refunded' : 'Spent'}
          </p>
          <p className="money mt-0.5 text-[clamp(30px,9vw,38px)] leading-none font-bold tracking-[-0.035em]">
            {formatMinor(Math.abs(netSpend), currency).replace(/\.00$/, '')}
          </p>
        </div>
        {budget !== null && (
          <p
            className={`money text-[13px] font-semibold ${over ? 'text-over' : 'text-muted-foreground'}`}
          >
            {formatShortMinor(Math.abs(budget - spent), currency)} {over ? 'over budget' : 'left'}
          </p>
        )}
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
