export type SyncState = 'pending' | 'syncing' | 'synced' | 'failed' | 'conflict'
export type RecordStatus = 'active' | 'archived' | 'deleted'
export type ExpenseContext = 'personal' | 'family' | 'group'
export type TransactionType = 'expense' | 'income' | 'refund' | 'transfer'
export type CategoryType = Exclude<TransactionType, 'refund'>
export type SplitMethod = 'equal' | 'exact_amount' | 'percentage' | 'shares'
export type AccountType =
  | 'bank'
  | 'credit_card'
  | 'deposit'
  | 'wallet'
  | 'loan'
  | 'liability'
  | 'asset'
  | 'other'
  | 'cash'
  | 'upi'
  | 'debit_card'
  | 'loan_payable'
  | 'money_lent'

export type Meal = 'breakfast' | 'lunch' | 'snacks' | 'dinner'

/** Fields every locally stored, syncable record carries. */
export interface Syncable {
  id: string // client-generated uuid, also the idempotency key
  version: number
  sync_state: SyncState
  status: RecordStatus
  created_at: string
  updated_at: string
}

export interface Account extends Syncable {
  name: string
  account_type: AccountType
  currency: string
  opening_balance: number
  /** Credit cards only, in minor units. */
  credit_limit: number | null
  /** Credit cards and loans: day of the month (1-31) the payment is due. */
  payment_due_day?: number | null
  is_default: boolean
}

/** Record that a card/loan due amount was paid. Kept for tracking only. */
export interface DuePayment extends Syncable {
  account_id: string
  amount_minor: number
  /** Portion of the payment that was interest (loans). */
  interest_minor: number
  due_date: string // YYYY-MM-DD
  paid_on: string // YYYY-MM-DD
}

export interface Category extends Syncable {
  name: string
  icon: string
  color: string | null
  transaction_type: CategoryType
  is_system: boolean
  is_hidden: boolean
}

export interface Merchant extends Syncable {
  name: string
  normalized_name: string
}

export interface Transaction extends Syncable {
  account_id: string | null
  transfer_to_account_id: string | null
  category_id: string | null
  group_id: string | null
  context: ExpenseContext
  transaction_type: TransactionType
  title: string
  long_description: string | null
  merchant: string | null
  amount_minor: number
  currency: string
  transaction_date: string
  notes: string | null
  is_shared: boolean
  split_method: SplitMethod | null
  /** The AI assistant that suggested it, if one did. Set by the server, never by the app. */
  added_by?: string
}

/** The fields of a transaction an AI assistant can suggest and the user can correct. */
export type SuggestedValues = Pick<
  Transaction,
  | 'account_id'
  | 'transfer_to_account_id'
  | 'category_id'
  | 'transaction_type'
  | 'title'
  | 'long_description'
  | 'merchant'
  | 'amount_minor'
  | 'transaction_date'
  | 'notes'
>

export interface SuggestedTransaction extends SuggestedValues {
  account: string | null
  transfer_to_account: string | null
  category: string | null
}

/** Something an AI assistant suggested, waiting for an answer. */
export interface Suggestion {
  id: string
  action: 'add' | 'edit' | 'delete'
  source: string
  /** What an edit or delete changes, and the version of it the assistant saw. */
  transaction_id: string | null
  base_version: number | null
  created_at: string
  current: SuggestedTransaction | null
  proposed: SuggestedTransaction | null
  possible_duplicate: { title: string; transaction_date: string } | null
  outdated: boolean
  /** Why the server refused the last answer, if it did. */
  problem: string | null
}

/** A suggestion as kept on this device, with what the server hasn't been told yet. */
export interface SuggestionRow extends Suggestion {
  answer: 'confirm' | 'dismiss' | null
  revised: Partial<SuggestedValues> | null
}

export interface Budget extends Syncable {
  group_id: string | null
  category_id: string | null
  name: string
  amount_minor: number
  currency: string
  period: 'weekly' | 'monthly' | 'yearly' | 'custom'
  period_start: string
  period_end: string | null
  alert_threshold_percent: number
  is_active: boolean
}

/** A single food item logged in a meal. Nutrition is a snapshot taken when saving. */
export interface MealLog extends Syncable {
  entry_date: string
  meal: Meal
  food_id: string
  food_name: string
  /** Unknown for some meals an AI assistant logged. */
  weight_g: number | null
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
  calories_100g: number | null
  protein_100g: number | null
  carbs_100g: number | null
  fat_100g: number | null
  image: string | null
  /** The AI assistant that logged it; empty when the user did. */
  added_by?: string | null
}

export interface GroupCache {
  id: string
  name: string
  description: string | null
  group_type: string
  currency: string
  created_by: string
  membership_status: 'active' | 'invited'
}
