import { txDay } from './transaction-time'
import { signedSpend } from './summary'
import type { Category, Transaction } from '@/db/types'

export interface MonthSpending {
  /** What each category took, net of refunds, most first. */
  categories: { name: string; value: number }[]
  /** Net of refunds, like the ledger's total. */
  spent: number
  today: number
  budget: number | null
  /** What can still be spent today without overrunning the month; null without a budget. */
  safeToday: number | null
}

/** How this month stands, for the top of Home. */
export function computeMonthSpending(input: {
  txs: Transaction[]
  cats: Category[]
  month: string
  today: string
  dayOfMonth: number
  daysInMonth: number
  budget: number | null
}): MonthSpending {
  const { txs, cats, month, today, dayOfMonth, daysInMonth, budget } = input
  const names = new Map(cats.map((c) => [c.id, c.name]))
  const totals = new Map<string, number>()
  let spent = 0
  let spentToday = 0
  for (const t of txs) {
    const day = txDay(t.transaction_date).slice(0, 10)
    const amount = signedSpend(t)
    if (amount === 0 || !day.startsWith(month)) continue
    const name = (t.category_id && names.get(t.category_id)) || 'Uncategorised'
    totals.set(name, (totals.get(name) ?? 0) + amount)
    spent += amount
    if (day === today) spentToday += amount
  }

  let safeToday: number | null = null
  if (budget !== null) {
    const daysLeft = Math.max(daysInMonth - dayOfMonth + 1, 1)
    const remainingAtDayStart = budget - (spent - spentToday)
    const dailyLimit = Math.floor(Math.max(remainingAtDayStart, 0) / daysLeft)
    safeToday = Math.max(dailyLimit - spentToday, 0)
  }

  return {
    categories: [...totals]
      .map(([name, value]) => ({ name, value }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value),
    spent: Math.max(spent, 0),
    today: Math.max(spentToday, 0),
    budget,
    safeToday,
  }
}
