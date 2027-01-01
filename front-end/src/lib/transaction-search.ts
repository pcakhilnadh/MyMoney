import type { Transaction } from '@/db/types'

/** Words are looked for in the title and merchant; a number also matches how an amount starts. */
export function matchesSearch(
  transaction: Pick<Transaction, 'title' | 'merchant' | 'amount_minor'>,
  query: string,
): boolean {
  const text = query.trim().toLowerCase()
  const number = text.replace(/[₹$€£,\s]/g, '')
  if (
    /^\d+(\.\d*)?$/.test(number) &&
    (transaction.amount_minor / 100).toFixed(2).startsWith(number)
  )
    return true
  return [transaction.title, transaction.merchant].some((part) =>
    part?.toLowerCase().includes(text),
  )
}
