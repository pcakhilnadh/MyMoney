import { txDay } from './transaction-time'
import type { Transaction } from '@/db/types'

export interface SpendPace {
  /** Cumulative net spend at the end of each day 1..today (index 0 is day 1). */
  cumulative: number[]
  spent: number
  spentToday: number
  /** Spend an even daily pace of the budget would have reached by the end of today. */
  idealToday: number | null
  /** Positive when spending is ahead of (above) the ideal pace. */
  ahead: number | null
  /** Day of the month the budget runs out at the current pace, or null if it lasts. */
  limitDay: number | null
  /** True when the limit was already reached rather than projected. */
  limitReached: boolean
  /** Average spend per day so far. */
  dailyRate: number
}

/**
 * The value at the top of the chart. Leaves room above whichever is higher, the budget or the
 * spending, so the line keeps climbing after the limit instead of flattening against the top.
 */
export function paceCeiling(cumulative: number[], budget: number | null): number {
  const peak = Math.max(...cumulative, 0)
  return budget === null ? Math.max(peak * 1.25, 1) : Math.max(budget, peak, 1) * 1.08
}

export function computeSpendPace(input: {
  txs: Transaction[]
  month: string
  dayOfMonth: number
  daysInMonth: number
  budget: number | null
}): SpendPace {
  const { txs, month, dayOfMonth, daysInMonth, budget } = input
  const perDay = Array.from({ length: dayOfMonth }, () => 0)
  for (const t of txs) {
    if (t.transaction_type !== 'expense' && t.transaction_type !== 'refund') continue
    if (!txDay(t.transaction_date).startsWith(month)) continue
    const day = Number(txDay(t.transaction_date).slice(8, 10))
    if (day < 1 || day > dayOfMonth) continue
    perDay[day - 1] += t.transaction_type === 'expense' ? t.amount_minor : -t.amount_minor
  }
  let running = 0
  const cumulative = perDay.map((value) => (running += value))
  return paceOn(cumulative, dayOfMonth, daysInMonth, budget)
}

/** How things stood at the end of `day`, knowing only what had been spent by then. */
export function paceOn(
  allDays: number[],
  day: number,
  daysInMonth: number,
  budget: number | null,
): SpendPace {
  const cumulative = allDays.slice(0, day)
  const spent = cumulative[day - 1] ?? 0
  const spentToday = spent - (cumulative[day - 2] ?? 0)
  const dailyRate = spent / day

  let limitDay: number | null = null
  let limitReached = false
  if (budget !== null && budget > 0) {
    const crossed = cumulative.findIndex((value) => value >= budget)
    if (crossed >= 0) {
      limitDay = crossed + 1
      limitReached = true
    } else if (dailyRate > 0) {
      const projected = Math.ceil(day + (budget - spent) / dailyRate)
      if (projected <= daysInMonth) limitDay = projected
    }
  }

  const idealToday = budget === null ? null : (budget * day) / daysInMonth
  return {
    cumulative,
    spent,
    spentToday,
    idealToday,
    ahead: idealToday === null ? null : spent - idealToday,
    limitDay,
    limitReached,
    dailyRate,
  }
}
