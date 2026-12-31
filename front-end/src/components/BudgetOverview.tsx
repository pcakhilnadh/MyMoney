import { Pencil, PiggyBank, Sparkles } from 'lucide-react'
import { BudgetBar } from '@/components/BudgetBar'
import { InsightTiles } from '@/components/InsightTiles'
import { SpendingBreakdown } from '@/components/SpendingBreakdown'
import { TEXT_TONES } from '@/lib/budget-tones'
import { Button, MetalCard } from '@/components/kit'
import { scopeWords, type BudgetInsights, type InsightScope } from '@/lib/budget-insights'
import type { CurrencyCode } from '@/lib/currency'
import { formatShortMinor } from '@/lib/money'

const tactile =
  'transition-[transform,box-shadow] duration-150 active:scale-95 active:shadow-[inset_2px_2px_5px_rgba(0,0,0,0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
const raised =
  'bg-gradient-to-br from-[#2a3260] to-[#1a2147] shadow-[3px_3px_8px_rgba(0,0,0,0.5),-1px_-1px_4px_rgba(148,176,255,0.1),inset_0_1px_0_rgba(255,255,255,0.1)] hover:shadow-[4px_4px_10px_rgba(0,0,0,0.55),-1px_-1px_5px_rgba(148,176,255,0.16),inset_0_1px_0_rgba(255,255,255,0.14)]'
const sectionTitle = 'text-[11px] font-semibold tracking-[0.18em] text-white/60 uppercase'

function Stat({
  label,
  value,
  hint,
  color,
}: {
  label: string
  value: string
  hint: string
  color?: string
}) {
  return (
    <div className="min-w-0 px-2.5 first:pl-0 last:pr-0">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="money mt-0.5 truncate text-sm font-semibold" style={{ color }}>
        {value}
      </dd>
      <dd className="truncate text-[10px] text-muted-foreground/70">{hint}</dd>
    </div>
  )
}

/** Takes the overview card's place until there is a monthly budget: one thing to do. */
function SetBudgetCard({ onSet }: { onSet: () => void }) {
  return (
    <MetalCard className="px-5 py-8">
      <div className="flex flex-col items-center gap-4 text-center">
        <span
          aria-hidden="true"
          className={`flex size-14 items-center justify-center rounded-2xl text-primary ${raised}`}
        >
          <PiggyBank size={26} />
        </span>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight">Set your budget</h2>
          <p className="text-sm text-muted-foreground">
            Choose what you want to spend in a month and see how much is left as you go.
          </p>
        </div>
        <Button className="w-full" onClick={onSet}>
          Set budget
        </Button>
      </div>
    </MetalCard>
  )
}

/**
 * The Budgets page: how the month is going against the budget, where the money went
 * category by category against each allocation, and what stands out.
 */
export function BudgetOverview({
  data,
  scope,
  currency,
  onEdit,
  onAddBudget,
  chart,
  rowExtra,
}: {
  data: BudgetInsights
  /** The month or the year shown, and where today is in it. */
  scope: InsightScope
  currency: CurrencyCode
  onEdit: () => void
  onAddBudget: () => void
  /** Shown at the bottom of the overview card (the year's months). */
  chart?: React.ReactNode
  /** Extra line under each breakdown row (a category's months). */
  rowExtra?: (categoryId: string | null) => React.ReactNode
}) {
  const money = (minor: number) => formatShortMinor(minor, currency)
  const words = scopeWords(scope.kind)
  const { total, spent, projected, perDayLeft, insights } = data
  const over = total !== null && spent > total
  // Insights compare categories with their budgets, so they wait for the first one.
  const allocates = data.allocated > 0
  const projectedOver = total !== null && projected > total

  return (
    <div className="space-y-4">
      {total === null ? (
        <SetBudgetCard onSet={onEdit} />
      ) : (
        <MetalCard className="p-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className={sectionTitle}>{scope.label}</h2>
              <button
                type="button"
                onClick={onEdit}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${raised} ${tactile}`}
              >
                <Pencil size={12} aria-hidden="true" />
                Modify budget
              </button>
            </div>

            <div>
              <p className="flex items-baseline gap-1.5">
                <span className="money text-2xl font-bold text-white tracking-tight">
                  {money(spent)}
                </span>
                <span className="text-sm text-muted-foreground">spent of {money(total)}</span>
              </p>
              <p
                className="mt-0.5 text-xs font-medium"
                style={{ color: over ? TEXT_TONES.over : undefined }}
              >
                {over ? (
                  `${money(spent - total)} over budget`
                ) : (
                  <span className="text-muted-foreground">
                    <span className="font-semibold text-foreground">{money(total - spent)}</span>{' '}
                    left
                    {scope.step < scope.steps
                      ? ` · ${words.unit} ${scope.step} of ${scope.steps}`
                      : ''}
                  </span>
                )}
              </p>
            </div>

            <div className="space-y-1">
              <BudgetBar
                spent={spent}
                limit={total}
                marker={scope.elapsed}
                label={words.used}
                className="h-2"
              />
              <p className="flex items-center justify-end gap-1.5 text-[10px] text-muted-foreground/70">
                <span aria-hidden="true" className="h-2.5 w-0.5 rounded-full bg-white/60" />
                where an even pace would be today
              </p>
            </div>

            <dl className="grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 pt-3">
              <Stat
                label={words.perLeft}
                value={perDayLeft === null ? '—' : over ? money(0) : money(perDayLeft)}
                hint={`for ${data.daysLeft} ${words.unit}${data.daysLeft === 1 ? '' : 's'}`}
                color={over ? TEXT_TONES.over : undefined}
              />
              <Stat
                label={words.end}
                value={money(projected)}
                hint="at this pace"
                color={projectedOver ? TEXT_TONES.near : undefined}
              />
              <Stat
                label="Unallocated"
                value={
                  data.overAllocated > 0 ? `−${money(data.overAllocated)}` : money(data.unallocated)
                }
                hint={
                  data.overAllocated > 0 ? 'over-allocated' : `${money(data.allocated)} allocated`
                }
                color={data.overAllocated > 0 ? TEXT_TONES.over : undefined}
              />
            </dl>

            {chart}
          </div>
        </MetalCard>
      )}

      <MetalCard className="p-4">
        <SpendingBreakdown
          data={data}
          scope={scope}
          rowExtra={rowExtra}
          currency={currency}
          action={
            <button
              type="button"
              onClick={onAddBudget}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${raised} ${tactile}`}
            >
              {allocates ? (
                <>
                  <Pencil size={12} aria-hidden="true" />
                  Modify allocation
                </>
              ) : (
                'Allocate'
              )}
            </button>
          }
        />
      </MetalCard>

      {(!allocates || insights.length > 0) && (
        <MetalCard className="p-4">
          <div className="space-y-3">
            <h2 className={`${sectionTitle} flex items-center gap-2`}>
              <Sparkles size={13} aria-hidden="true" />
              Insights
            </h2>
            {allocates ? (
              <InsightTiles insights={insights} />
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Allocate money to at least one category to see your insights.
                </p>
                <button
                  type="button"
                  onClick={onAddBudget}
                  className={`w-full rounded-xl px-3 py-2.5 text-sm font-semibold ${raised} ${tactile}`}
                >
                  Allocate to categories
                </button>
              </>
            )}
          </div>
        </MetalCard>
      )}
    </div>
  )
}
