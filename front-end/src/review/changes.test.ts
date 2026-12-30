import { describe, expect, it } from 'vitest'
import type { SuggestedTransaction } from '@/db/types'
import { listChanges } from './changes'

const lunch: SuggestedTransaction = {
  account_id: 'bank',
  transfer_to_account_id: null,
  category_id: 'food',
  transaction_type: 'expense',
  title: 'Lunch',
  long_description: null,
  merchant: null,
  amount_minor: 25_000,
  transaction_date: '2026-12-10T12:00:00Z',
  notes: null,
  account: 'Bank',
  transfer_to_account: null,
  category: 'Food',
}

describe('listChanges', () => {
  it('lists only what an edit changes, as the user reads it', () => {
    const proposed = { ...lunch, amount_minor: 30_050, category: 'Travel', merchant: 'Cafe' }
    expect(listChanges(lunch, proposed, 'INR')).toEqual([
      { label: 'Amount', from: '₹250.00', to: '₹300.50' },
      { label: 'Category', from: 'Food', to: 'Travel' },
      { label: 'Merchant', from: 'None', to: 'Cafe' },
    ])
  })

  it('treats the same moment written differently as no change', () => {
    const proposed = { ...lunch, transaction_date: '2026-12-10T12:00:00+00:00' }
    expect(listChanges(lunch, proposed, 'INR')).toEqual([])
  })
})
