import { currentDay, currentMonth, signedSpend } from './summary'
import { txDay } from './transaction-time'
import type { Category, Transaction } from '@/db/types'

/** All spending here is net of refunds, like the ledger's total. */
export interface MonthSpending {
  /** What each category took this month, most first. */
  categories: { name: string; value: number }[]
  spent: number
  budget: number | null
  today: number
  /** This week, Sunday to Saturday; null for the days still to come. */
  week: (number | null)[]
  /** Today's place in `week`. */
  weekday: number
  /** What was spent last month up to this same day. */
  lastMonth: number
}

/** How this month stands, for the top of Home. `txs` starts with last month's. */
export function computeMonthSpending(input: {
  txs: Transaction[]
  cats: Category[]
  now: Date
  budget: number | null
}): MonthSpending {
  const { txs, cats, now, budget } = input
  const month = currentMonth(now)
  const previous = currentMonth(new Date(now.getFullYear(), now.getMonth() - 1, 1))
  const names = new Map(cats.map((c) => [c.id, c.name]))
  const byCategory = new Map<string, number>()
  const byDay = new Map<string, number>()
  let spent = 0
  let lastMonth = 0
  for (const t of txs) {
    const amount = signedSpend(t)
    if (amount === 0) continue
    const day = txDay(t.transaction_date).slice(0, 10)
    byDay.set(day, (byDay.get(day) ?? 0) + amount)
    if (day.startsWith(previous) && Number(day.slice(8)) <= now.getDate()) lastMonth += amount
    if (!day.startsWith(month)) continue
    spent += amount
    const name = (t.category_id && names.get(t.category_id)) || 'Uncategorised'
    byCategory.set(name, (byCategory.get(name) ?? 0) + amount)
  }

  const weekday = now.getDay()
  const spentOn = (day: number) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - weekday + day)
    return Math.max(byDay.get(currentDay(date)) ?? 0, 0)
  }
  return {
    categories: [...byCategory]
      .map(([name, value]) => ({ name, value }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value),
    spent: Math.max(spent, 0),
    budget,
    today: spentOn(weekday),
    week: Array.from({ length: 7 }, (_, day) => (day > weekday ? null : spentOn(day))),
    weekday,
    lastMonth: Math.max(lastMonth, 0),
  }
}
