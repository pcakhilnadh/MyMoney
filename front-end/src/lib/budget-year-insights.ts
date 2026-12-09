import { txDay } from './transaction-time'
import type { Budget, Category, Transaction } from '@/db/types'
import { totalAllocated } from '@/lib/budget'
import {
  computeYearOverview,
  netSpend,
  spendBetween,
  type YearOverview,
} from '@/lib/budget-periods'
import type {
  BudgetInsights,
  CategoryInsightRow,
  Insight,
  InsightTone,
} from '@/lib/budget-insights'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const TONE_ORDER: Record<InsightTone, number> = { critical: 0, warning: 1, good: 2, info: 3 }

function listNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export interface YearInsights extends BudgetInsights {
  /** The month-by-month picture behind it (12 months, category rows). */
  overview: YearOverview
  /** Share of the year passed (0-1). */
  elapsed: number
}

/**
 * The year in the same shape as the month's `BudgetInsights`, so the same cards show it:
 * spend against the monthly total × 12, each category against its yearly budget (its monthly
 * budget × 12), and a ranked list of findings.
 * "Days" become months: `daysLeft` is months left, `perDayLeft` per month left, and
 * `lastMonthToDate` / each row's `lastMonth` are last year to the same date.
 * `txs` must cover last year and this year.
 */
export function computeYearInsights(input: {
  txs: Transaction[]
  cats: Category[]
  budgets: Budget[]
  year: number
  today: string
  fmt: (minor: number) => string
}): YearInsights {
  const { txs, cats, budgets, year, today, fmt } = input
  const overview = computeYearOverview({ txs, cats, budgets, year, today })
  const thisYear = Number(today.slice(0, 4))
  const asOf = year < thisYear ? `${year}-12-31` : today
  const lastYearTo = `${year - 1}${asOf.slice(4)}`
  const total = overview.plan
  const spent = overview.spent
  const elapsed = overview.elapsed

  const counts = new Map<string | null, number>()
  let largest: Transaction | null = null
  for (const t of txs) {
    if (!txDay(t.transaction_date).startsWith(`${year}-`) || t.transaction_type !== 'expense') continue
    const key = t.category_id ?? null
    counts.set(key, (counts.get(key) ?? 0) + 1)
    if (!largest || t.amount_minor > largest.amount_minor) largest = t
  }
  const lastYearToDate = Math.max(
    txs
      .filter((t) => {
        const day = txDay(t.transaction_date).slice(0, 10)
        return day >= `${year - 1}-01-01` && day <= lastYearTo
      })
      .reduce((sum, t) => sum + netSpend(t), 0),
    0,
  )

  const rows: CategoryInsightRow[] = overview.rows.map((r) => {
    return {
      categoryId: r.categoryId,
      name: r.name,
      spent: r.total,
      allocated: r.annual,
      share: spent > 0 ? Math.min(r.total / spent, 1) : 0,
      status: r.status,
      count: counts.get(r.categoryId) ?? 0,
      lastMonth: Math.max(spendBetween(txs, r.categoryId, `${year - 1}-01-01`, lastYearTo), 0),
    }
  })
  rows.sort((a, b) => b.spent - a.spent || (b.allocated ?? 0) - (a.allocated ?? 0))

  const overRows = rows.filter((r) => r.status === 'over')
  const nearRows = rows.filter((r) => r.status === 'near')
  const unbudgetedRows = rows.filter((r) => r.status === 'unbudgeted' && r.spent > 0)
  const overspend = overRows.reduce((sum, r) => sum + r.spent - (r.allocated ?? 0), 0)
  const unbudgetedSpent = unbudgetedRows.reduce((sum, r) => sum + r.spent, 0)
  const allocated = totalAllocated(budgets) * 12
  const unallocated = total === null ? 0 : Math.max(total - allocated, 0)
  const overAllocated = total === null ? 0 : Math.max(allocated - total, 0)
  const monthsLeft = year < thisYear ? 0 : 12 - Number(today.slice(5, 7)) + 1
  const projected = elapsed < 1 ? overview.projected : spent
  const perMonthLeft =
    total === null ? null : Math.max(Math.floor((total - spent) / Math.max(monthsLeft, 1)), 0)
  const notable = Math.max(total !== null ? total * 0.02 : 0, 50_000)
  const monthWord = (n: number) => `${n} month${n === 1 ? '' : 's'}`

  const insights: Insight[] = []
  if (total !== null && total > 0) {
    if (spent > total)
      insights.push({
        id: 'month-over',
        tone: 'critical',
        title: 'Over budget',
        value: fmt(spent - total),
        detail: monthsLeft > 0 ? `with ${monthWord(monthsLeft)} to go` : `in ${year}`,
        text: `You're ${fmt(spent - total)} over the ${fmt(total)} budget for ${year}.`,
        visual: { kind: 'share', value: 1 },
      })
    else if (elapsed < 1 && projected > total)
      insights.push({
        id: 'month-projected',
        tone: 'warning',
        title: 'Heading over',
        value: `+${fmt(projected - total)}`,
        detail: `by year end · keep to ${fmt(perMonthLeft ?? 0)}/month`,
        text: `At this pace you'll spend ${fmt(projected)} in ${year}, ${fmt(projected - total)} over budget.`,
        visual: { kind: 'share', value: Math.min(spent / total, 1) },
      })
    else if (spent > 0 && elapsed < 1)
      insights.push({
        id: 'projected-savings',
        tone: 'good',
        title: 'On course to save',
        value: fmt(total - projected),
        detail: 'by year end, if this pace holds',
        text: `At this pace you'll finish ${year} ${fmt(total - projected)} under budget.`,
        visual: { kind: 'share', value: projected / total },
      })
  }
  if (overRows.length > 0)
    insights.push({
      id: 'categories-over',
      tone: 'critical',
      title: 'Over for the year',
      value: fmt(overspend),
      detail: listNames(overRows.slice(0, 2).map((r) => r.name)),
      text: `${listNames(overRows.map((r) => r.name))} ${overRows.length === 1 ? 'is' : 'are'} ${fmt(overspend)} over the year's budget.`,
    })
  if (nearRows.length > 0) {
    const used = Math.max(...nearRows.map((r) => r.spent / (r.allocated ?? 1)))
    insights.push({
      id: 'categories-near',
      tone: 'warning',
      title: 'Near limit',
      value: `${Math.round(used * 100)}%`,
      detail: listNames(nearRows.slice(0, 2).map((r) => r.name)),
      text: `${listNames(nearRows.map((r) => r.name))} ${nearRows.length === 1 ? 'has' : 'have'} used most of the year's budget.`,
      visual: { kind: 'share', value: Math.min(used, 1) },
    })
  }
  const budgeted = rows.filter((r) => r.allocated !== null)
  if (budgeted.length > 0 && overRows.length === 0 && nearRows.length === 0 && spent > 0)
    insights.push({
      id: 'all-within',
      tone: 'good',
      title: 'Within budget',
      value: `${budgeted.length}/${budgeted.length}`,
      detail: 'budgeted categories this year',
      text: `All ${budgeted.length} budgeted categories are within their budget for ${year}.`,
    })
  if (total !== null && overview.overMonths > 0)
    insights.push({
      id: 'months-over',
      tone: 'info',
      title: 'Months over',
      value: `${overview.overMonths} of ${overview.judgedMonths}`,
      detail: `past the ${fmt(overview.monthlyTotal ?? 0)} monthly budget`,
      text: `${overview.overMonths} of ${overview.judgedMonths} months went past the monthly budget.`,
      visual: { kind: 'share', value: overview.overMonths / Math.max(overview.judgedMonths, 1) },
    })
  const unbudgetedShare = spent > 0 ? unbudgetedSpent / spent : 0
  if (unbudgetedSpent > 0 && (unbudgetedSpent >= notable || unbudgetedShare >= 0.2))
    insights.push({
      id: 'unbudgeted',
      tone: total !== null && unbudgetedSpent >= notable ? 'warning' : 'info',
      title: 'No budget',
      value: fmt(unbudgetedSpent),
      detail: `${Math.round(unbudgetedShare * 100)}% · ${unbudgetedRows[0].name}${unbudgetedRows.length > 1 ? ` +${unbudgetedRows.length - 1}` : ''}`,
      text: `${fmt(unbudgetedSpent)} went to categories without a budget: ${listNames(unbudgetedRows.map((r) => r.name))}.`,
      visual: { kind: 'share', value: unbudgetedShare },
    })
  if (lastYearToDate > 0 && spent > 0) {
    const diff = spent - lastYearToDate
    const pct = Math.round((Math.abs(diff) / lastYearToDate) * 100)
    const same = pct < 5
    insights.push({
      id: 'vs-last-month',
      tone: same || Math.abs(diff) < notable ? 'info' : diff > 0 ? 'warning' : 'good',
      title: 'vs last year',
      value: same ? 'Same' : `${diff > 0 ? '+' : '−'}${pct}%`,
      detail: same
        ? 'as by this date last year'
        : `${fmt(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} by now`,
      text: same
        ? `About the same as by this date last year (${fmt(lastYearToDate)}).`
        : `${fmt(Math.abs(diff))} (${pct}%) ${diff > 0 ? 'more' : 'less'} than by this date last year.`,
      visual: { kind: 'compare', before: lastYearToDate, after: spent },
    })
  }
  const peak = Math.max(...overview.months)
  // Only worth saying when spending is spread over more than one month.
  if (peak > 0 && overview.months.filter((v) => v > 0).length > 1) {
    const at = overview.months.indexOf(peak)
    insights.push({
      id: 'top-category',
      tone: 'info',
      title: 'Biggest month',
      value: fmt(peak),
      detail: `${MONTHS[at]} · ${Math.round((peak / spent) * 100)}% of the year`,
      text: `${MONTHS[at]} was the biggest month at ${fmt(peak)}.`,
      visual: { kind: 'share', value: peak / spent },
    })
  }
  const big = largest as Transaction | null
  if (big && spent > 0) {
    const category =
      (big.category_id && cats.find((c) => c.id === big.category_id)?.name) || 'Uncategorised'
    insights.push({
      id: 'largest-expense',
      tone: 'info',
      title: 'Largest expense',
      value: fmt(big.amount_minor),
      detail: `${big.title || category} · ${Number(txDay(big.transaction_date).slice(8, 10))} ${MONTHS[Number(txDay(big.transaction_date).slice(5, 7)) - 1]}`,
      text: `The largest expense in ${year} is ${fmt(big.amount_minor)} on ${big.title || category} (${category}).`,
      visual: { kind: 'share', value: big.amount_minor / spent },
    })
  }
  insights.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone])

  return {
    total,
    spent,
    allocated,
    unallocated,
    overAllocated,
    overspend,
    unbudgetedSpent,
    projected,
    idealToday: total === null ? null : Math.round(total * elapsed),
    daysLeft: monthsLeft,
    perDayLeft: perMonthLeft,
    lastMonthToDate: lastYearToDate,
    rows,
    insights,
    overview,
    elapsed,
  }
}
