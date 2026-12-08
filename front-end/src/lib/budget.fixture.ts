import type { Budget } from '@/db/types'

/** A budget row for tests. */
export function budget(
  id: string,
  amount: number,
  categoryId: string | null,
  name: string,
  period: Partial<Pick<Budget, 'period' | 'period_start' | 'period_end'>> = {},
): Budget {
  return {
    id,
    group_id: null,
    category_id: categoryId,
    name,
    amount_minor: amount,
    currency: 'INR',
    period: 'monthly',
    period_start: '2026-11-01',
    period_end: null,
    alert_threshold_percent: 80,
    is_active: true,
    version: 1,
    sync_state: 'pending',
    status: 'active',
    created_at: '',
    updated_at: '',
    ...period,
  } as Budget
}
