import { useState } from 'react'
import { Button, CurrencyInput, MetalCard } from '@/components/kit'
import { AllocationInput } from '@/components/AllocationInput'
import { useDialog } from '@/components/DialogProvider'
import { budgetsRepo } from '@/db/repos'
import type { Budget, Category } from '@/db/types'
import {
  findTotalBudget,
  monthlyFromYearly,
  overAllocationAfter,
  totalAllocated,
} from '@/lib/budget'
import { TEXT_TONES } from '@/lib/budget-tones'
import { formatMinor } from '@/lib/money'
import { currentMonth } from '@/lib/summary'
import { useCurrency } from '@/money/CurrencyContext'

/**
 * A category's budget, always stored monthly. Entered as a monthly amount (the yearly figure is
 * × 12), or with `yearly` as a yearly amount that is saved as ÷ 12, rounded up to the paisa.
 * Full page in the editor; `inline` drops the heading for use inside a list.
 */
export function BudgetForm({
  category,
  budgets,
  existing,
  onDone,
  inline = false,
  yearly = false,
}: {
  category: Category
  budgets: Budget[]
  existing: Budget | undefined
  /** Called after saving, removing or cancelling (`removed` when the budget was deleted). */
  onDone: (result: 'saved' | 'removed' | 'cancelled') => void
  inline?: boolean
  /** Enter a yearly amount instead of a monthly one. */
  yearly?: boolean
}) {
  const { currency } = useCurrency()
  const { confirm } = useDialog()
  const factor = yearly ? 12 : 1
  // What the field shows, in the form's unit; `monthly` is what gets saved.
  const [amount, setAmount] = useState((existing?.amount_minor ?? 0) * factor)
  const monthly = yearly ? monthlyFromYearly(amount) : amount
  const money = (minor: number) => formatMinor(minor, currency)
  const total = findTotalBudget(budgets)
  const over = monthly > 0 ? overAllocationAfter(budgets, monthly, existing?.id) : 0
  const available = total
    ? Math.max(total.amount_minor - totalAllocated(budgets, existing?.id), 0) * factor
    : 0
  const unit = yearly ? 'Yearly' : 'Monthly'

  async function save() {
    if (monthly <= 0) return
    const values = {
      group_id: null,
      category_id: category.id,
      name: category.name,
      amount_minor: monthly,
      currency,
      period: 'monthly' as const,
      period_start: existing?.period_start ?? `${currentMonth()}-01`,
      period_end: null,
      alert_threshold_percent: existing?.alert_threshold_percent ?? 80,
      is_active: true,
    }
    if (existing) await budgetsRepo.update(existing.id, values)
    else await budgetsRepo.create(values)
    onDone('saved')
  }

  async function remove() {
    if (!existing) return
    const ok = await confirm({
      title: `Remove the ${category.name} budget?`,
      message: 'Its spending stays; the category just has no budget.',
      confirmLabel: 'Remove budget',
      tone: 'destructive',
    })
    if (!ok) return
    await budgetsRepo.remove(existing.id)
    onDone('removed')
  }

  const fields = (
    <>
      {total ? (
        <AllocationInput
          label={`${unit} budget`}
          totalLabel={`${unit.toLowerCase()} total`}
          value={amount}
          onChange={setAmount}
          total={total.amount_minor * factor}
          available={available}
          currency={currency}
        />
      ) : (
        <CurrencyInput label={`${unit} budget`} value={amount} onChange={setAmount} />
      )}
      <dl className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3 text-xs">
        <div>
          <dt className="text-muted-foreground">
            {yearly ? 'Saved monthly budget' : 'Projected yearly budget'}
          </dt>
          <dd className="money mt-0.5 font-semibold">{money(yearly ? monthly : amount * 12)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Overall {unit.toLowerCase()} budget</dt>
          <dd className="money mt-0.5 font-semibold">
            {total ? money(total.amount_minor * factor) : 'Not set'}
          </dd>
        </div>
      </dl>
      {over > 0 && (
        <p className="text-xs" style={{ color: TEXT_TONES.near }}>
          Over-allocated: categories would take {money(over * factor)} more than the overall{' '}
          {unit.toLowerCase()} budget.
        </p>
      )}
    </>
  )
  const canSave = monthly > 0

  if (inline)
    return (
      <div className="space-y-4">
        {fields}
        <div className="flex gap-2">
          <Button className="flex-1" disabled={!canSave} onClick={() => void save()}>
            Save budget
          </Button>
          <Button variant="outline" className="flex-1" onClick={() => onDone('cancelled')}>
            Cancel
          </Button>
        </div>
        {existing && (
          <button
            type="button"
            onClick={() => void remove()}
            className="w-full text-center text-xs font-semibold text-destructive"
          >
            Remove {category.name} budget
          </button>
        )}
      </div>
    )

  return (
    <>
      <h1 className="text-xl leading-tight font-semibold tracking-tight">{category.name} budget</h1>
      <MetalCard className="space-y-4 p-4">{fields}</MetalCard>
      <Button className="w-full" disabled={!canSave} onClick={() => void save()}>
        Save budget
      </Button>
      {existing && (
        <Button variant="outline" className="w-full" onClick={() => void remove()}>
          Remove budget
        </Button>
      )}
    </>
  )
}
