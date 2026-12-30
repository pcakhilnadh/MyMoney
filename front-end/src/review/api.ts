import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/auth/AuthContext'
import { api } from '@/auth/api'
import type { Transaction, TransactionType } from '@/db/types'

export interface SuggestedTransaction {
  account_id: string | null
  transfer_to_account_id: string | null
  category_id: string | null
  transaction_type: TransactionType
  title: string
  long_description: string | null
  merchant: string | null
  amount_minor: number
  transaction_date: string
  notes: string | null
  account: string | null
  transfer_to_account: string | null
  category: string | null
}

/** Something an AI assistant suggested, waiting for an answer. */
export interface Suggestion {
  id: string
  action: 'add' | 'edit' | 'delete'
  source: string
  created_at: string
  current: SuggestedTransaction | null
  proposed: SuggestedTransaction | null
  possible_duplicate: { title: string; transaction_date: string } | null
  outdated: boolean
}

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

export const SUGGESTIONS_KEY = ['suggestions']

/** The review list lives on the server only: nothing in it counts until it is confirmed. */
export function useSuggestions() {
  const token = useAuth().token ?? ''
  return useQuery({
    queryKey: SUGGESTIONS_KEY,
    queryFn: () => api<Suggestion[]>('/money/suggestions', token),
    enabled: !!token,
    staleTime: 30_000,
    retry: 1,
  })
}
