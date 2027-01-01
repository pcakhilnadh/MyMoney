import {
  createElement,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Card } from '@/components/kit'
import { NEAR_SHARE } from '@/lib/budget-insights'
import type { CategoryBudgetRow } from '@/lib/budget-overview'
import { categoryIcon } from '@/lib/category-icon'
import type { CurrencyCode } from '@/lib/currency'
import { formatShortMinor as money } from '@/lib/money'

/** One category as a tank: the more of its budget is spent, the higher the liquid. */
function Tank({ row, currency }: { row: CategoryBudgetRow; currency: CurrencyCode }) {
  const { name, spent, budget, ratio } = row
  const left = (budget ?? 0) - spent
  const figure =
    ratio === null
      ? `${money(spent, currency)} spent`
      : left === 0
        ? 'At limit'
        : `${money(Math.abs(left), currency)} ${left < 0 ? 'over' : 'left'}`
  const label =
    ratio === null
      ? `${name}, no budget`
      : `${name}, ${money(spent, currency)} of ${money(budget ?? 0, currency)}, ${figure}`
  const tone = ratio === null ? 'none' : ratio > 1 ? 'over' : ratio >= NEAR_SHARE ? 'near' : 'ok'

  return (
    <div role="group" aria-label={label} className="tank" data-tone={tone}>
      {ratio !== null && ratio > 0 && (
        <div
          aria-hidden="true"
          className="tank-liquid"
          style={{ '--level': Math.min(ratio, 1) } as CSSProperties}
        >
          <Wave />
          <Wave />
        </div>
      )}
      <span className="tank-name">
        {createElement(categoryIcon(name, 'expense'), {
          'aria-hidden': true,
          size: 18,
          className: 'shrink-0',
        })}
        <span className="line-clamp-2">{name}</span>
      </span>
      <span className="money tank-figure">{figure}</span>
    </div>
  )
}

/** Two ripples and the liquid under them; sliding by one ripple loops without a seam. */
function Wave() {
  return (
    <svg viewBox="0 0 200 100" preserveAspectRatio="none">
      <path d="M0 4C25 0 25 0 50 4S75 8 100 4S125 0 150 4S175 8 200 4V100H0Z" />
    </svg>
  )
}

/** The month's top categories by spend, most first, budgeted or not. */
export function BudgetsCard({
  rows,
  currency,
}: {
  rows: CategoryBudgetRow[]
  currency: CurrencyCode
}) {
  const navigate = useNavigate()
  const stop = (e: MouseEvent) => e.stopPropagation()
  // The tanks fill the first time they are seen, and are still while out of sight.
  const tanks = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  const [inView, setInView] = useState(false)
  const empty = rows.length === 0
  useEffect(() => {
    if (!tanks.current) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting)
        if (entry.isIntersecting) setSeen(true)
      },
      { threshold: 0.25 },
    )
    observer.observe(tanks.current)
    return () => observer.disconnect()
  }, [empty])

  return (
    <div
      role="link"
      tabIndex={0}
      aria-label="Open budget breakdown"
      className="cursor-pointer rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      onClick={() => navigate('/money/budgets')}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          navigate('/money/budgets')
        }
      }}
    >
      <Card className="space-y-3 !p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="label">Budgets</h2>
          <Link
            to="/money/budgets"
            onClick={stop}
            className="shrink-0 text-xs font-semibold text-primary"
          >
            View all
          </Link>
        </div>

        {empty ? (
          <p className="text-xs text-muted-foreground">Nothing spent this month yet.</p>
        ) : (
          <div
            ref={tanks}
            className="tanks"
            data-seen={seen || undefined}
            data-moving={inView || undefined}
          >
            {rows.map((row) => (
              <Tank key={row.categoryId ?? 'none'} row={row} currency={currency} />
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
