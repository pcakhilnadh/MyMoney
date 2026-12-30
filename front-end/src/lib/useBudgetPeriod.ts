import { useSearchParams } from 'react-router-dom'
import { currentMonth } from '@/lib/summary'

export type BudgetPeriod = 'month' | 'year'

/**
 * The month or year a budget page shows. Kept in the URL, so going back returns to the same
 * place, and `query` carries it over to the next page.
 */
export function useBudgetPeriod() {
  const [params, setParams] = useSearchParams()
  const thisMonth = currentMonth()
  const thisYear = Number(thisMonth.slice(0, 4))
  // `?view=year` was briefly a tab of its own.
  const period: BudgetPeriod =
    params.get('period') === 'year' || params.get('view') === 'year' ? 'year' : 'month'
  const requestedMonth = params.get('month')
  const month =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) && requestedMonth <= thisMonth
      ? requestedMonth
      : thisMonth
  const requestedYear = Number(params.get('year'))
  const year =
    Number.isInteger(requestedYear) && requestedYear > 1999 && requestedYear <= thisYear
      ? requestedYear
      : Number(month.slice(0, 4))

  const kept = new URLSearchParams(params)
  kept.delete('view')
  if (period === 'year') kept.set('period', 'year')
  const query = kept.size > 0 ? `?${kept}` : ''

  function update(next: Partial<Record<'period' | 'month' | 'year', string>>) {
    const merged = new URLSearchParams(kept)
    for (const [key, value] of Object.entries(next)) merged.set(key, value)
    setParams(merged, { replace: true })
  }

  return { period, month, year, thisMonth, thisYear, query, update }
}
