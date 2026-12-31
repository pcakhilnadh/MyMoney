import { SplitBar } from './SplitBar'

/** Spending against a budget: what fits in it, then what is left or what ran over. */
export function BudgetSplitBar({
  spent,
  budget,
  color,
  className,
}: {
  spent: number
  budget: number
  color: string
  className?: string
}) {
  const used = budget > 0 ? Math.round((spent / budget) * 100) : 100
  return (
    <SplitBar
      label={`${used}% of the monthly budget used`}
      className={className}
      parts={[
        { name: 'spent', value: Math.min(spent, budget), color },
        { name: 'left', value: budget - spent, color: 'rgba(255,255,255,0.11)' },
        { name: 'over', value: spent - budget, color: 'var(--over)' },
      ]}
    />
  )
}
