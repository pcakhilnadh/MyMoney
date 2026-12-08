import { useState } from 'react'
import { Button, CurrencyInput, MetalCard, PageHeader } from '@/components/kit'
import { AllocationInput } from '@/components/AllocationInput'
import { useDialog } from '@/components/DialogProvider'
import { budgetsRepo } from '@/db/repos'
import type { Budget, Category } from '@/db/types'
import { findTotalBudget, overAllocationAfter, totalAllocated } from '@/lib/budget'
import { TEXT_TONES } from '@/lib/budget-tones'
import { formatMinor } from '@/lib/money'
import { currentMonth } from '@/lib/summary'
import { useCurrency } from '@/money/CurrencyContext'

/**
 * A category's monthly budget, with its yearly figure (× 12, not editable) and how it fits the
 * monthly total. Full page in the editor; `inline` drops the heading for use inside a list.
 */
export function BudgetForm({
  category,
  budgets,
  existing,
  onDone,
  inline = false,
}: {
  category: Category
  budgets: Budget[]
  existing: Budget | undefined
  /** Called after saving, removing or cancelling (`removed` when the budget was deleted). */
  onDone: (result: 'saved' | 'removed' | 'cancelled') => void
  inline?: boolean
}) {
  const { currency } = useCurrency()
  const { confirm } = useDialog()
  const [amount, setAmount] = useState(existing?.amount_minor ?? 0)
  const money = (minor: number) => formatMinor(minor, currency)
  const total = findTotalBudget(budgets)
  const over = amount > 0 ? overAllocationAfter(budgets, amount, existing?.id) : 0
  const available = total
    ? Math.max(total.amount_minor - totalAllocated(budgets, existing?.id), 0)
    : 0

  async function save() {
    if (amount <= 0) return
    const values = {
      group_id: null,
      category_id: category.id,
      name: category.name,
      amount_minor: amount,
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
          label="Monthly budget"
          value={amount}
          onChange={setAmount}
          total={total.amount_minor}
          available={available}
          currency={currency}
        />
      ) : (
        <CurrencyInput label="Monthly budget" value={amount} onChange={setAmount} />
      )}
      <dl className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3 text-xs">
        <div>
          <dt className="text-muted-foreground">Yearly budget</dt>
          <dd className="money mt-0.5 font-semibold" aria-label="Yearly budget">
            {money(amount * 12)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Monthly total</dt>
          <dd className="money mt-0.5 font-semibold">
            {total ? money(total.amount_minor) : 'Not set'}
          </dd>
        </div>
      </dl>
      {over > 0 && (
        <p className="text-xs" style={{ color: TEXT_TONES.near }}>
          {money(over)} over the monthly total.
        </p>
      )}
    </>
  )
  const canSave = amount > 0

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
      <PageHeader title={`${category.name} budget`} />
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
