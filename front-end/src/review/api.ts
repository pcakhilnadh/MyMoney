import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { Suggestion, Transaction } from '@/db/types'
import { requestSync } from '@/sync/bus'
import { waitingSuggestions } from './store'

/** What the suggestion is about, in the shape the ledger's own list and details show. */
export function asTransaction(suggestion: Suggestion): Transaction {
  const values = (suggestion.proposed ?? suggestion.current)!
  return {
    ...values,
    id: suggestion.id,
    context: 'personal',
    group_id: null,
    currency: '',
    is_shared: false,
    split_method: null,
    version: 0,
    status: 'active',
    sync_state: 'synced',
    created_at: suggestion.created_at,
    updated_at: suggestion.created_at,
  }
}

const CHECK_EVERY_MS = 30_000
let checkedAt = 0

/** What waits for review, from this device. Undefined only while it opens. */
export function useSuggestions(): Suggestion[] | undefined {
  // An assistant may have suggested something while the app stayed open.
  useEffect(() => {
    if (Date.now() - checkedAt < CHECK_EVERY_MS) return
    checkedAt = Date.now()
    requestSync('money')
  }, [])
  return useLiveQuery(waitingSuggestions, [])
}
