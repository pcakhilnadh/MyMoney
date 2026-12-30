import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAccessToken } from '@/auth/api'
import { db } from '@/db/db'
import { transactionsRepo } from '@/db/repos'
import type { SuggestedTransaction, SuggestionRow, Transaction } from '@/db/types'
import { countPending, moneySync, runSync } from '@/sync/engine'
import {
  confirmSuggestion,
  dismissSuggestion,
  reviseSuggestion,
  storeSuggestions,
  waitingSuggestions,
} from './store'

const values: SuggestedTransaction = {
  account_id: 'bank',
  transfer_to_account_id: null,
  category_id: 'food',
  transaction_type: 'expense',
  title: 'Lunch',
  long_description: null,
  merchant: null,
  amount_minor: 25_000,
  transaction_date: '2026-12-10T12:00:00.000Z',
  notes: null,
  account: 'Bank',
  transfer_to_account: null,
  category: 'Food',
}

const { account: _a, transfer_to_account: _t, category: _c, ...fields } = values
const lunch: Transaction = {
  ...fields,
  id: 'lunch',
  group_id: null,
  context: 'personal',
  currency: 'INR',
  is_shared: false,
  split_method: null,
  version: 3,
  status: 'active',
  sync_state: 'synced',
  created_at: '2026-12-10T12:00:00.000Z',
  updated_at: '2026-12-10T12:00:00.000Z',
}

type FromServer = Omit<SuggestionRow, 'answer' | 'revised' | 'problem'>
const add: FromServer = {
  id: 'new',
  action: 'add',
  source: 'Claude',
  transaction_id: null,
  base_version: null,
  created_at: '2026-12-10T13:00:00.000Z',
  current: null,
  proposed: { ...values, title: 'Metro', amount_minor: 5_000 },
  possible_duplicate: null,
  outdated: false,
}
const edit: FromServer = {
  ...add,
  id: 'change',
  action: 'edit',
  transaction_id: 'lunch',
  base_version: 3,
  current: values,
  proposed: { ...values, amount_minor: 30_000 },
}

/** Stands in for the server; `reply` can refuse a request or act while it is on its way. */
function serve(
  pulled: object = {},
  reply: (request: string) => number | undefined | Promise<number | undefined> = () => undefined,
) {
  const requests: string[] = []
  const pushed: Record<string, { id: string }[]>[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const path = String(input).replace(/^.*\/v1/, '')
      const request = `${init?.method ?? 'GET'} ${path}`
      requests.push(request)
      const status = (await reply(request)) ?? 200
      if (status !== 200) return Response.json({ detail: 'Unknown account' }, { status })
      if (path === '/sync/money/push') {
        pushed.push(JSON.parse(String(init!.body)))
        return Response.json({ accepted: [], conflicts: [] })
      }
      return Response.json({ server_time: '2026-12-11T00:00:00Z', ...pulled })
    }),
  )
  return { requests, pushed, sync: () => runSync(moneySync, 'token', 'user') }
}

const waiting = async (id: string) => (await waitingSuggestions()).find((item) => item.id === id)!

describe('suggestions on this device', () => {
  beforeEach(async () => {
    const stored = new Map([[moneySync.cursorKey('user'), '2026-12-10T00:00:00Z']])
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    })
    await Promise.all(db.tables.map((table) => table.clear()))
    await db.transactions.add(lunch)
    await storeSuggestions([add, edit])
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    setAccessToken(null)
  })

  it('puts a corrected and confirmed one in the ledger before anything is sent', async () => {
    await reviseSuggestion('new', { title: 'Metro card' })
    expect((await waiting('new')).proposed?.title).toBe('Metro card')
    await confirmSuggestion(await waiting('new'), 'INR')
    expect(await transactionsRepo.get('new')).toMatchObject({
      title: 'Metro card',
      added_by: 'Claude',
      currency: 'INR',
    })
    expect(await waiting('new')).toBeUndefined()
    expect(await countPending(moneySync)).toBe(1)

    const server = serve({ suggestions: [edit] })
    expect(await server.sync()).toBe(0)
    expect(server.requests.filter((request) => request.includes('suggestions'))).toEqual([
      'PATCH /money/suggestions/new',
      'POST /money/suggestions/new/confirm',
    ])
    expect(await countPending(moneySync)).toBe(0)
  })

  it('sends the answer before a later edit of the same transaction', async () => {
    await confirmSuggestion(await waiting('change'), 'INR')
    expect(await db.transactions.get('lunch')).toMatchObject({ amount_minor: 30_000, version: 4 })
    await transactionsRepo.update('lunch', { title: 'Late lunch' })
    const server = serve()
    await server.sync()
    expect(server.requests.slice(1, 3)).toEqual([
      'POST /money/suggestions/change/confirm',
      'POST /sync/money/push',
    ])
    expect(server.pushed[0].transactions[0]).toMatchObject({ title: 'Late lunch', version: 5 })
  })

  it('leaves a transaction alone when it is confirmed while a sync is running', async () => {
    const stale = { transactions: [{ ...lunch, title: 'Old copy' }] }
    const server = serve(stale, async (request) => {
      if (request.startsWith('GET /sync')) await confirmSuggestion(await waiting('change'), 'INR')
      return undefined
    })
    await server.sync()
    expect(await db.transactions.get('lunch')).toMatchObject({ amount_minor: 30_000, version: 4 })
    expect(await countPending(moneySync)).toBe(1)
  })

  it('undoes what the server refuses and says why', async () => {
    await confirmSuggestion(await waiting('new'), 'INR')
    await confirmSuggestion(await waiting('change'), 'INR')
    const server = serve({ transactions: [lunch], suggestions: [add, edit] }, (request) =>
      request.endsWith('/confirm') ? 422 : undefined,
    )
    expect(await server.sync()).toBe(2)
    expect(server.requests.at(-1)).toBe('GET /sync/money/pull') // everything, not only what is new
    expect(await transactionsRepo.get('new')).toBeUndefined()
    expect(await db.transactions.get('lunch')).toMatchObject({ amount_minor: 25_000, version: 3 })
    expect((await waiting('new')).problem).toBe('Unknown account')
  })

  it('keeps an answer for later when the server cannot be reached', async () => {
    await dismissSuggestion('new')
    const server = serve({}, (request) => (request.includes('dismiss') ? 503 : undefined))
    await expect(server.sync()).rejects.toThrow()
    await storeSuggestions([add, edit])
    expect(await waiting('new')).toBeUndefined()
    expect(await countPending(moneySync)).toBe(1)
  })

  it('spots a changed transaction and a likely duplicate by itself', async () => {
    expect((await waiting('new')).possible_duplicate).toBeNull()
    await reviseSuggestion('new', { amount_minor: 25_000 })
    expect((await waiting('new')).possible_duplicate?.title).toBe('Lunch')
    await transactionsRepo.update('lunch', { title: 'Late lunch' })
    const change = await waiting('change')
    expect(change.outdated).toBe(true)
    await expect(confirmSuggestion(change, 'INR')).rejects.toThrow('has changed')
  })
})
