import { txDay } from './transaction-time'
import type { Budget, Category, Transaction } from '@/db/types'
import { categoryBudgets, findTotalBudget } from '@/lib/budget'

/** Net spend of one transaction: expenses count, refunds give back, everything else is 0. */
export function netSpend(t: Transaction): number {
  if (t.transaction_type === 'expense') return t.amount_minor
  if (t.transaction_type === 'refund') return -t.amount_minor
  return 0
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Last day (YYYY-MM-DD) of a `YYYY-MM` month. */
export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${month}-${pad(new Date(y, m, 0).getDate())}`
}

/** Days from `start` to `end` (YYYY-MM-DD), both included. */
function daysInclusive(start: string, end: string): number {
  const ms = Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)
  return Math.round(ms / 86_400_000) + 1
}

/** Share (0-1) of `year` that has passed by the end of `asOf` (YYYY-MM-DD). */
export function yearElapsed(year: number, asOf: string): number {
  const start = `${year}-01-01`
  const end = `${year}-12-31`
  if (asOf < start) return 0
  if (asOf >= end) return 1
  return daysInclusive(start, asOf) / daysInclusive(start, end)
}

/** Net spend in a category (null: uncategorised) between two dates, both included. */
export function spendBetween(
  txs: Transaction[],
  categoryId: string | null,
  start: string,
  end: string,
): number {
  let sum = 0
  for (const t of txs) {
    if ((t.category_id ?? null) !== categoryId) continue
    const day = txDay(t.transaction_date).slice(0, 10)
    if (day < start || day > end) continue
    sum += netSpend(t)
  }
  return sum
}

/** Net spend per category (null: uncategorised) in a `YYYY-MM` month. */
export function spendByCategory(txs: Transaction[], month: string): Map<string | null, number> {
  const totals = new Map<string | null, number>()
  for (const t of txs) {
    if (!txDay(t.transaction_date).startsWith(month)) continue
    const key = t.category_id ?? null
    totals.set(key, (totals.get(key) ?? 0) + netSpend(t))
  }
  return totals
}

/** Net spend per month (index 0 = January) for each category (null: uncategorised) in `year`. */
export function monthGrid(
  txs: Transaction[],
  year: number,
  amountOf: (t: Transaction) => number = netSpend,
): Map<string | null, number[]> {
  const grid = new Map<string | null, number[]>()
  const prefix = `${year}-`
  for (const t of txs) {
    if (!txDay(t.transaction_date).startsWith(prefix)) continue
    const amount = amountOf(t)
    if (amount === 0) continue
    const key = t.category_id ?? null
    const row = grid.get(key) ?? Array.from({ length: 12 }, () => 0)
    row[Number(txDay(t.transaction_date).slice(5, 7)) - 1] += amount
    grid.set(key, row)
  }
  return grid
}

/** Months of `year` that count so far by `today` (YYYY-MM-DD): 12 for past years, 0 for future. */
export function monthsSoFar(year: number, today: string): number {
  const thisYear = Number(today.slice(0, 4))
  if (year < thisYear) return 12
  if (year > thisYear) return 0
  return Number(today.slice(5, 7))
}

export type YearRowStatus = 'over' | 'near' | 'ok' | 'unbudgeted'

export interface YearCategoryRow {
  categoryId: string | null
  name: string
  /** Net spend per month, January first (negative months shown as 0). */
  months: number[]
  /** Net spend over the year so far. */
  total: number
  budget: Budget | null
  /** The yearly budget: the monthly budget × 12. */
  annual: number | null
  /** How many months so far went past the monthly budget. */
  overMonths: number
  status: YearRowStatus
}

export interface YearOverview {
  year: number
  /** Total spend per month, January first. */
  months: number[]
  spent: number
  /** Monthly total × 12, or null without a monthly total. */
  plan: number | null
  monthlyTotal: number | null
  /** Months judged so far and how many of them went past the monthly total. */
  judgedMonths: number
  overMonths: number
  /** Share of the year passed. */
  elapsed: number
  /** Year-end spend if the pace so far continues. */
  projected: number
  rows: YearCategoryRow[]
}

const NEAR = 0.85

/**
 * The year at a glance: total spend per month against the monthly total, and every category's
 * month-by-month spend judged on its yearly budget (the monthly budget × 12), so a couple of
 * big months (two trips a year) don't read as overspending. `txs` must cover the year.
 */
export function computeYearOverview(input: {
  txs: Transaction[]
  cats: Category[]
  budgets: Budget[]
  year: number
  today: string
}): YearOverview {
  const { txs, cats, budgets, year, today } = input
  const names = new Map(cats.map((c) => [c.id, c.name]))
  const grid = monthGrid(txs, year)
  const judged = monthsSoFar(year, today)
  const asOf = year < Number(today.slice(0, 4)) ? `${year}-12-31` : today
  const byCategory = new Map(categoryBudgets(budgets).map((b) => [b.category_id, b]))
  for (const key of byCategory.keys()) if (!grid.has(key)) grid.set(key, Array(12).fill(0))

  const rows: YearCategoryRow[] = []
  for (const [categoryId, raw] of grid) {
    const months = raw.map((v) => Math.max(v, 0))
    const total = Math.max(
      raw.reduce((s, v) => s + v, 0),
      0,
    )
    const budget = byCategory.get(categoryId) ?? null
    if (total <= 0 && !budget) continue
    const annual = budget ? budget.amount_minor * 12 : null
    rows.push({
      categoryId,
      name: (categoryId && names.get(categoryId)) || budget?.name || 'Uncategorised',
      months,
      total,
      budget,
      annual,
      overMonths: budget
        ? months.slice(0, judged).filter((v) => v > budget.amount_minor).length
        : 0,
      status:
        annual === null
          ? 'unbudgeted'
          : total > annual
            ? 'over'
            : total >= annual * NEAR
              ? 'near'
              : 'ok',
    })
  }
  rows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))

  const totals = Array.from({ length: 12 }, (_, i) =>
    Math.max(
      [...grid.values()].reduce((s, row) => s + row[i], 0),
      0,
    ),
  )
  const spent = totals.reduce((s, v) => s + v, 0)
  const monthlyTotal = findTotalBudget(budgets)?.amount_minor ?? null
  const elapsed = yearElapsed(year, asOf)
  return {
    year,
    months: totals,
    spent,
    plan: monthlyTotal === null ? null : monthlyTotal * 12,
    monthlyTotal,
    judgedMonths: judged,
    overMonths:
      monthlyTotal === null ? 0 : totals.slice(0, judged).filter((v) => v > monthlyTotal).length,
    elapsed,
    projected: elapsed > 0 ? Math.round(spent / elapsed) : 0,
    rows,
  }
}

const STRIP_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/** Screen-reader text for a 12-month strip, up to the months so far. */
export function stripLabel(
  name: string,
  row: { months: number[] },
  judged: number,
  money: (n: number) => string,
) {
  return `${name} by month: ${row.months
    .slice(0, Math.max(judged, 1))
    .map((v, i) => `${STRIP_MONTHS[i]} ${money(v)}`)
    .join(', ')}`
}
