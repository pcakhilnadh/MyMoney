import { formatMinor } from '@/lib/money'
import type { CurrencyCode } from '@/lib/currency'
import type { SuggestedTransaction } from '@/db/types'

export interface Change {
  label: string
  from: string
  to: string
}

const TYPES = { expense: 'Expense', income: 'Income', refund: 'Refund', transfer: 'Transfer' }

export const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

/** The fields an edit would change, as the user would read them. */
export function listChanges(
  current: SuggestedTransaction,
  proposed: SuggestedTransaction,
  currency: CurrencyCode,
): Change[] {
  const fields: [string, (t: SuggestedTransaction) => string | null][] = [
    ['Type', (t) => TYPES[t.transaction_type]],
    ['Title', (t) => t.title],
    ['Amount', (t) => formatMinor(t.amount_minor, currency)],
    ['Date', (t) => formatWhen(t.transaction_date)],
    ['Category', (t) => t.category],
    ['Account', (t) => t.account],
    ['To account', (t) => t.transfer_to_account],
    ['Merchant', (t) => t.merchant],
    ['Description', (t) => t.long_description],
    ['Notes', (t) => t.notes],
  ]
  return fields
    .map(([label, read]) => ({
      label,
      from: read(current) || 'None',
      to: read(proposed) || 'None',
    }))
    .filter((change) => change.from !== change.to)
}
