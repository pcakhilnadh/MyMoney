import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { CircleCheck, OctagonAlert, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from '@/components/kit'
import type { CurrencyCode } from '@/lib/currency'
import { formatCompactMinor } from '@/lib/money'
import { paceCeiling, paceOn, type SpendPace } from '@/lib/spend-pace'

const W = 340
const H = 190
const PAD = { left: 6, right: 12, top: 30, bottom: 24 }
const PLOT_W = W - PAD.left - PAD.right
const PLOT_H = H - PAD.top - PAD.bottom

const LINE = '#8aa8ff'
const AMBER = '#f5ae4b'
// The amber of the limit line, faded so the figures sit back into the card.
const SOFT_AMBER = 'rgba(245,174,75,0.72)'
const CRITICAL = '#f2878f'
const CAUTION = '#e6c879'
const GOOD = '#7fd8a6'
/** Share of the budget spent that counts as near the limit. */
const NEAR_SHARE = 0.85
const IDEAL = 'rgba(180,190,230,0.45)'
/** Finger travel, in px, that tells a sideways swipe from a scroll or a tap. */
const SWIPE = 6
const GLIDE = 'transition-[transform,width] duration-150 ease-out motion-reduce:transition-none'

/**
 * Spending this month against an even pace. Hovering, swiping or the arrow keys go back to any
 * earlier day, and the whole card shows how things stood then; leaving returns to today.
 */
export function SpendPaceCard({
  pace,
  budget,
  dayOfMonth,
  daysInMonth,
  monthStart,
  currency,
}: {
  pace: SpendPace
  budget: number | null
  dayOfMonth: number
  daysInMonth: number
  /** First day of the displayed month, used to format the projected date. */
  monthStart: Date
  currency: CurrencyCode
}) {
  const { cumulative } = pace
  const chartRef = useRef<HTMLDivElement>(null)
  const clipId = useId()
  // The earlier day being looked at; null is today.
  const [picked, setPicked] = useState<number | null>(null)
  const touch = useRef<{ x: number; y: number; swiping: boolean } | null>(null)
  const day = Math.min(picked ?? dayOfMonth, dayOfMonth)
  const past = day < dayOfMonth
  const { spent, ahead, limitDay, limitReached, dailyRate } = past
    ? paceOn(cumulative, day, daysInMonth, budget)
    : pace
  const span = Math.max(daysInMonth - 1, 1)
  // Spending per day is above what the budget allows per day.
  const overPace = budget !== null && budget > 0 && dailyRate > budget / daysInMonth
  const x = (day: number) => PAD.left + ((day - 1) / span) * PLOT_W
  const yMax = paceCeiling(cumulative, budget)
  const y = (value: number) =>
    PAD.top + PLOT_H - (Math.min(Math.max(value, 0), yMax) / yMax) * PLOT_H

  const dateLabel = (date: number) =>
    new Date(monthStart.getFullYear(), monthStart.getMonth(), date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    })

  const points = cumulative.map((value, index) => ({ px: x(index + 1), py: y(value) }))
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.px},${p.py}`).join(' ')
  const lastPoint = points[points.length - 1]
  const point = points[day - 1]
  const areaPath = `${linePath} L${lastPoint.px},${PAD.top + PLOT_H} L${points[0].px},${
    PAD.top + PLOT_H
  } Z`

  // Projection continues today's average pace to the month's end, clipped at the chart top.
  let projection: { x2: number; y2: number } | null = null
  if (!past && dailyRate > 0 && dayOfMonth < daysInMonth) {
    const endValue = spent + dailyRate * (daysInMonth - dayOfMonth)
    if (endValue <= yMax) projection = { x2: x(daysInMonth), y2: y(endValue) }
    else {
      const dayAtTop = dayOfMonth + (yMax - spent) / dailyRate
      projection = { x2: x(dayAtTop), y2: y(yMax) }
    }
  }

  // One status, worst first: already over, will run out, close to it, or fine.
  const status: { label: string; color: string; Icon: typeof CircleCheck } | null =
    budget === null
      ? null
      : limitReached && limitDay !== null
        ? { label: `Limit hit on ${dateLabel(limitDay)}`, color: CRITICAL, Icon: OctagonAlert }
        : limitDay !== null
          ? { label: `Limit by ${dateLabel(limitDay)}`, color: AMBER, Icon: TriangleAlert }
          : budget > 0 && spent >= budget * NEAR_SHARE
            ? {
                label: `Near limit · ${Math.round((spent / budget) * 100)}%`,
                color: CAUTION,
                Icon: TriangleAlert,
              }
            : { label: 'On track', color: GOOD, Icon: CircleCheck }

  // Whole rupees: paise only add noise to a chart label.
  const fmt = (minor: number) => formatCompactMinor(Math.round(minor / 100) * 100, currency)
  // Past the budget, pace no longer matters: say how far over, matching the overview.
  const youLabel = past
    ? `${fmt(spent)} spent`
    : budget !== null && spent > budget
      ? `You · ${fmt(spent - budget)} over budget`
      : ahead === null
        ? `You · ${fmt(spent)}`
        : `You · ${fmt(Math.abs(ahead))} ${ahead > 0 ? 'above pace' : 'below pace'}`
  const anchor = point.px > W * 0.7 ? 'end' : point.px < W * 0.2 ? 'start' : 'middle'
  // The label sits on whichever side of the chart the day shown isn't.
  const idealAt = point.px > W * 0.5 ? 0.25 : 0.8
  const idealY = budget !== null ? y(budget * idealAt) : 0

  // On a phone the picked day stays after lifting the finger, until something else is tapped.
  useEffect(() => {
    if (picked === null) return
    const onDown = (event: globalThis.PointerEvent) => {
      if (!chartRef.current?.contains(event.target as Node)) setPicked(null)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [picked])

  function pick(clientX: number) {
    const box = chartRef.current?.getBoundingClientRect()
    if (!box) return
    const px = ((clientX - box.left) / box.width) * W
    const nearest = Math.round(((px - PAD.left) / PLOT_W) * span) + 1
    const next = Math.min(Math.max(nearest, 1), dayOfMonth)
    setPicked(next === dayOfMonth ? null : next)
  }

  function onPointerDown(event: PointerEvent) {
    if (event.pointerType !== 'mouse')
      touch.current = { x: event.clientX, y: event.clientY, swiping: false }
  }
  function onPointerMove(event: PointerEvent) {
    if (event.pointerType === 'mouse') return pick(event.clientX)
    const start = touch.current
    if (!start) return
    const across = Math.abs(event.clientX - start.x)
    if (!start.swiping && across > SWIPE && across > Math.abs(event.clientY - start.y))
      start.swiping = true
    if (start.swiping) pick(event.clientX)
  }
  function onPointerUp(event: PointerEvent) {
    // A tap picks the day under it.
    if (touch.current && !touch.current.swiping) pick(event.clientX)
    touch.current = null
  }
  function onKeyDown(event: KeyboardEvent) {
    const steps: Record<string, number> = {
      ArrowLeft: day - 1,
      ArrowDown: day - 1,
      ArrowRight: day + 1,
      ArrowUp: day + 1,
      Home: 1,
      End: dayOfMonth,
      Escape: dayOfMonth,
    }
    const next = steps[event.key]
    if (next === undefined) return
    event.preventDefault()
    setPicked(next >= dayOfMonth ? null : Math.max(next, 1))
  }

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="label whitespace-nowrap">Spend vs. pace</div>
        {status && (
          <span
            className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
            style={{ color: status.color, backgroundColor: `${status.color}1f` }}
          >
            <status.Icon size={12} aria-hidden="true" />
            {status.label}
          </span>
        )}
      </div>

      <div
        ref={chartRef}
        role="slider"
        tabIndex={0}
        aria-label="Spending so far, by day of the month"
        aria-valuemin={1}
        aria-valuemax={dayOfMonth}
        aria-valuenow={day}
        aria-valuetext={`${past ? dateLabel(day) : 'Today'}: ${fmt(spent)} spent${
          ahead === null
            ? ''
            : `, ${fmt(Math.abs(ahead))} ${ahead > 0 ? 'above' : 'below'} the ideal pace`
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (touch.current = null)}
        onPointerLeave={(event) => event.pointerType === 'mouse' && setPicked(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setPicked(null)}
        // Sideways swipes move through the days; up and down still scrolls the page.
        className="cursor-crosshair touch-pan-y rounded-lg select-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden="true">
          <defs>
            <linearGradient id="pace-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={LINE} stopOpacity="0.4" />
              <stop offset="100%" stopColor={LINE} stopOpacity="0" />
            </linearGradient>
            <clipPath id={clipId}>
              <rect x="0" y="0" height={H} className={GLIDE} style={{ width: point.px }} />
            </clipPath>
          </defs>

          {budget !== null && (
            <>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(budget)}
                y2={y(budget)}
                stroke={AMBER}
                strokeOpacity="0.7"
                strokeDasharray="1.5 3"
                strokeLinecap="round"
              />
              <text x={PAD.left} y={y(budget) - 5} fontSize="10" fill={AMBER}>
                {formatCompactMinor(budget, currency)} limit
              </text>
              <line
                x1={x(1)}
                y1={y(budget / daysInMonth)}
                x2={x(daysInMonth)}
                y2={y(budget)}
                stroke={IDEAL}
                strokeDasharray="4 3"
              />
              <text x={x(daysInMonth * idealAt)} y={idealY + 16} fontSize="10" fill="#9fb0ee">
                Ideal pace
              </text>
            </>
          )}

          {/* The whole month stays faintly visible; the fill and bright line stop at the day shown. */}
          {points.length > 1 && (
            <path
              data-line="month"
              d={linePath}
              fill="none"
              stroke={LINE}
              strokeOpacity="0.28"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <g clipPath={`url(#${clipId})`}>
            <path d={areaPath} fill="url(#pace-area)" />
            {points.length > 1 && (
              <path
                d={linePath}
                fill="none"
                stroke={LINE}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </g>

          {projection && (
            <line
              x1={lastPoint.px}
              y1={lastPoint.py}
              x2={projection.x2}
              y2={projection.y2}
              stroke={AMBER}
              strokeWidth="3"
              strokeDasharray="5 4"
              strokeLinecap="round"
            />
          )}
          {!past && budget !== null && limitDay !== null && !limitReached && (
            <circle cx={x(limitDay)} cy={y(budget)} r="5" fill={AMBER} />
          )}

          {past && (
            <line
              x1={point.px}
              x2={point.px}
              y1={point.py}
              y2={PAD.top + PLOT_H}
              stroke="#fff"
              strokeOpacity="0.35"
            />
          )}
          <circle
            r="6"
            fill="#fff"
            className={GLIDE}
            style={{ transform: `translate(${point.px}px, ${point.py}px)` }}
          />
          <text
            x={point.px}
            y={Math.max(point.py - 13, 12)}
            fontSize="11"
            fontWeight="500"
            fill="var(--foreground)"
            textAnchor={anchor}
          >
            {youLabel}
          </text>

          {/* The month's first and last day give way to the day shown when it is right beside them. */}
          {point.px - x(1) > (anchor === 'middle' ? 28 : 14) && (
            <text x={PAD.left} y={H - 6} fontSize="10" fill="#8e8ea0">
              1
            </text>
          )}
          <text
            x={point.px}
            y={H - 6}
            fontSize="10"
            fontWeight="600"
            fill="var(--foreground)"
            textAnchor={anchor}
          >
            {past ? dateLabel(day) : 'Today'}
          </text>
          {x(daysInMonth) - point.px > (anchor === 'middle' ? 34 : 18) && (
            <text x={W - PAD.right} y={H - 6} fontSize="10" fill="#8e8ea0" textAnchor="end">
              {daysInMonth}
            </text>
          )}
        </svg>
      </div>

      <dl
        className={`grid divide-x divide-white/10 border-t border-white/10 pt-3 ${budget === null ? 'grid-cols-2' : 'grid-cols-3'}`}
      >
        <div className="min-w-0 pr-2.5">
          <dt className="text-[11px] text-muted-foreground/80">Spent / day</dt>
          <dd
            className="money mt-0.5 truncate text-sm font-medium text-foreground/70"
            style={overPace ? { color: SOFT_AMBER } : undefined}
          >
            {formatCompactMinor(Math.round(dailyRate), currency)}
          </dd>
          <dd className="text-[10px] text-muted-foreground/60">
            {past ? `by ${dateLabel(day)}` : 'actual so far'}
          </dd>
        </div>
        {budget === null ? (
          <div className="min-w-0 pl-4">
            <Link to="/money/budgets" className="text-xs font-semibold text-primary">
              Set a monthly budget to see your pace
            </Link>
          </div>
        ) : (
          <>
            <div className="min-w-0 px-2.5">
              <dt className="text-[11px] text-muted-foreground">Budget / day</dt>
              <dd className="money mt-0.5 truncate text-sm font-medium text-foreground/70">
                {formatCompactMinor(Math.round(budget / daysInMonth), currency)}
              </dd>
              <dd className="text-[10px] text-muted-foreground/60">to stay within</dd>
            </div>
            <div className="min-w-0 pl-2.5">
              <dt className="text-[11px] text-muted-foreground">Month end</dt>
              <dd
                className="money mt-0.5 truncate text-sm font-medium text-foreground/70"
                style={limitDay !== null ? { color: SOFT_AMBER } : undefined}
              >
                {formatCompactMinor(Math.round(dailyRate * daysInMonth), currency)}
              </dd>
              <dd className="text-[10px] text-muted-foreground/60">
                {past ? 'at that pace' : 'at this pace'}
              </dd>
            </div>
          </>
        )}
      </dl>
    </Card>
  )
}
