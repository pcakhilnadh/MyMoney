/**
 * AI suggestions on this device. They arrive with the My Money sync; corrections and answers are
 * saved here first, so reviewing is instant and works offline, and reach the server on a later
 * sync. A confirmed one is put in the ledger at once, as the copy the server will make.
 */
import { ApiError, api } from '@/auth/api'
import { db } from '@/db/db'
import { merchantsRepo } from '@/db/repos'
import type { SuggestedValues, Suggestion, SuggestionRow, Transaction } from '@/db/types'
import { requestSync } from '@/sync/bus'

const DAY = 24 * 60 * 60 * 1000
const isUnsent = (row: SuggestionRow) => row.answer !== null || row.revised !== null
/** The transaction a suggestion is about. A confirmed add keeps the suggestion's own id. */
const targetId = (row: SuggestionRow) => row.transaction_id ?? row.id

async function possibleDuplicate(values: SuggestedValues): Promise<Transaction | null> {
  const moment = Date.parse(values.transaction_date)
  const around = (days: number) => new Date(moment + days * DAY).toISOString()
  const near = await db.transactions
    .where('transaction_date')
    .between(around(-2), around(2))
    .reverse()
    .filter(
      (tx) =>
        tx.status === 'active' &&
        tx.context === 'personal' &&
        tx.transaction_type === values.transaction_type &&
        tx.amount_minor === values.amount_minor &&
        Math.abs(Date.parse(tx.transaction_date) - moment) <= DAY,
    )
    .first()
  return near ?? null
}

/** What still waits for an answer, checked against this device's own records. */
export async function waitingSuggestions(): Promise<Suggestion[]> {
  const rows = await unansweredSuggestions()
  return Promise.all(
    rows.map(async (row) => {
      const target = row.transaction_id ? await db.transactions.get(row.transaction_id) : undefined
      let proposed = row.proposed
      if (proposed && row.revised) {
        const values = { ...proposed, ...row.revised }
        const accountName = async (id: string | null) =>
          id ? ((await db.accounts.get(id))?.name ?? null) : null
        proposed = {
          ...values,
          account: await accountName(values.account_id),
          transfer_to_account: await accountName(values.transfer_to_account_id),
          category: values.category_id
            ? ((await db.categories.get(values.category_id))?.name ?? null)
            : null,
        }
      }
      return {
        ...row,
        proposed,
        outdated:
          row.outdated ||
          (!!target && (target.version !== row.base_version || target.status !== 'active')),
        possible_duplicate:
          row.action === 'add' && proposed ? await possibleDuplicate(proposed) : null,
      }
    }),
  )
}

export const unansweredSuggestions = async () =>
  (await db.suggestions.toArray()).filter((row) => row.answer === null)

/** The user's corrections, made before confirming. */
export async function reviseSuggestion(id: string, values: Partial<SuggestedValues>) {
  await db.transaction('rw', db.suggestions, async () => {
    const row = await db.suggestions.get(id)
    if (!row || row.answer) throw new Error('This suggestion was already answered')
    await db.suggestions.update(id, { revised: { ...row.revised, ...values }, problem: null })
  })
  requestSync('money')
}

export async function dismissSuggestion(id: string) {
  await db.suggestions.update(id, { answer: 'dismiss' })
  requestSync('money')
}

/** Puts it in the ledger now; the server makes the same change on the next sync. */
export async function confirmSuggestion({ id, proposed }: Suggestion, currency: string) {
  await db.transaction('rw', db.suggestions, db.transactions, async () => {
    const row = await db.suggestions.get(id)
    if (!row || row.answer) return
    const now = new Date().toISOString()
    const values = row.proposed && editable({ ...row.proposed, ...row.revised })
    if (row.action === 'add') {
      await db.transactions.put({
        ...values!,
        id,
        context: 'personal',
        group_id: null,
        currency,
        is_shared: false,
        split_method: null,
        added_by: row.source,
        version: 1,
        status: 'active',
        // The answer is what waits to be sent, not this copy.
        sync_state: 'synced',
        created_at: now,
        updated_at: now,
      })
    } else {
      const target = await db.transactions.get(row.transaction_id!)
      if (!target || target.version !== row.base_version || target.status !== 'active')
        throw new Error('This transaction has changed since it was suggested')
      await db.transactions.put({
        ...target,
        ...(row.action === 'edit' ? values : { status: 'deleted' as const }),
        version: target.version + 1,
        updated_at: now,
      })
    }
    await db.suggestions.update(id, { answer: 'confirm', problem: null })
  })
  if (proposed?.merchant) await merchantsRepo.ensure(proposed.merchant)
  requestSync('money')
}

/** Nothing to check first: it isn't a likely duplicate, out of date, refused before or a delete. */
export const isReady = ({ action, outdated, problem, possible_duplicate }: Suggestion) =>
  action !== 'delete' && !outdated && !problem && !possible_duplicate

/**
 * Confirms one after the other, and says how many. One that no longer fits, such as the same
 * purchase suggested twice, keeps waiting for the user to look at.
 */
export async function confirmAll(suggestions: Suggestion[], currency: string): Promise<number> {
  let done = 0
  for (const suggestion of suggestions) {
    try {
      const { action, proposed } = suggestion
      if (action === 'add' && (await possibleDuplicate(proposed!))) continue
      await confirmSuggestion(suggestion, currency)
      done += 1
    } catch (error) {
      console.error('Unable to confirm a suggestion', error)
    }
  }
  return done
}

function editable(values: SuggestedValues): SuggestedValues {
  return {
    transaction_type: values.transaction_type,
    account_id: values.account_id,
    transfer_to_account_id: values.transfer_to_account_id,
    category_id: values.category_id,
    title: values.title,
    long_description: values.long_description,
    merchant: values.merchant,
    amount_minor: values.amount_minor,
    transaction_date: values.transaction_date,
    notes: values.notes,
  }
}

// ─── Sync ────────────────────────────────────────────────────────────────────────────────

export const countUnsentAnswers = async () =>
  (await db.suggestions.toArray()).filter(isUnsent).length

/** Transactions that must neither be sent nor replaced until their answer reaches the server. */
export async function heldTransactionIds(): Promise<Set<string>> {
  const rows = await db.suggestions.toArray()
  return new Set(rows.filter((row) => row.answer === 'confirm').map(targetId))
}

/**
 * Sends corrections and answers. When the server refuses one, what it changed here is undone and
 * `onRefused` runs first, so the next pull brings the server's copies back.
 */
export async function sendAnswers(token: string, onRefused: () => void): Promise<number> {
  let undone = 0
  for (const { id } of (await db.suggestions.toArray()).filter(isUnsent)) {
    const path = `/money/suggestions/${id}`
    const row = (await db.suggestions.get(id))!
    try {
      if (row.revised && row.answer !== 'dismiss') {
        const sent = JSON.stringify(row.revised)
        await api(path, token, { method: 'PATCH', body: sent })
        await db.transaction('rw', db.suggestions, async () => {
          const latest = await db.suggestions.get(id)
          if (latest?.proposed && JSON.stringify(latest.revised) === sent)
            await db.suggestions.update(id, {
              proposed: { ...latest.proposed, ...latest.revised },
              revised: null,
            })
        })
      }
      if (row.answer) {
        await api(`${path}/${row.answer}`, token, { method: 'POST' })
        await db.suggestions.delete(id)
      }
    } catch (error) {
      if (!(error instanceof ApiError) || ![404, 409, 422].includes(error.status)) throw error
      if (row.answer === 'dismiss') {
        await db.suggestions.delete(id) // answered elsewhere
        continue
      }
      onRefused()
      undone += 1
      await db.transaction('rw', db.suggestions, db.transactions, async () => {
        if (row.answer === 'confirm') {
          if (row.action === 'add') await db.transactions.delete(id)
          else await db.transactions.update(targetId(row), { version: 0, sync_state: 'synced' })
        }
        await db.suggestions.update(id, { answer: null, revised: null, problem: error.message })
      })
    }
  }
  return undone
}

/** Takes the server's list, keeping what was answered or corrected here in the meantime. */
export async function storeSuggestions(
  list: Omit<SuggestionRow, 'answer' | 'revised' | 'problem'>[],
) {
  await db.transaction('rw', db.suggestions, async () => {
    const local = new Map((await db.suggestions.toArray()).map((row) => [row.id, row]))
    const unsent = [...local.values()].filter(isUnsent)
    await db.suggestions.clear()
    await db.suggestions.bulkPut([
      ...list.map((row) => ({
        ...row,
        answer: null,
        revised: null,
        problem: local.get(row.id)?.problem ?? null,
      })),
      ...unsent,
    ])
  })
}
