import type { Page } from '@playwright/test'

/** Adds `count` expenses straight to the local ledger, one per hour, in `month` (YYYY-MM). */
export async function seedLedger(page: Page, month: string, count: number) {
  await page.evaluate(
    ({ month, count }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('exptracker-1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction(['accounts', 'transactions'], 'readwrite')
          const now = new Date().toISOString()
          const base = {
            version: 1,
            sync_state: 'synced',
            status: 'active',
            created_at: now,
            updated_at: now,
          }
          tx.objectStore('accounts').put({
            ...base,
            id: 'acc-ledger',
            name: 'Ledger test',
            account_type: 'cash',
            currency: 'INR',
            opening_balance: 0,
            credit_limit: null,
            is_default: false,
          })
          for (let i = 0; i < count; i += 1) {
            const day = String(1 + Math.floor(i / 2)).padStart(2, '0')
            tx.objectStore('transactions').put({
              ...base,
              id: `tx-${i}`,
              account_id: 'acc-ledger',
              transfer_to_account_id: null,
              category_id: null,
              group_id: null,
              context: 'personal',
              transaction_type: 'expense',
              title: `Purchase ${i + 1}`,
              long_description: null,
              merchant: null,
              amount_minor: 1000 + i,
              currency: 'INR',
              transaction_date: `${month}-${day}T${String(8 + (i % 2) * 4).padStart(2, '0')}:00:00.000Z`,
              notes: null,
              is_shared: false,
              split_method: null,
            })
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    { month, count },
  )
}

export const previousMonth = () => {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
