import { expect, test } from '@playwright/test'
import { fakeSignIn } from './helpers'

// [day, rupees]: past the ₹90,000 budget on the 21st, then smaller spends to ₹1,05,100.
const SPENDS = [
  [1, 33_000],
  [8, 6_000],
  [13, 12_000],
  [19, 7_000],
  [21, 34_000],
  [22, 6_500],
  [25, 2_500],
  [28, 2_200],
  [30, 1_900],
]

test('the pace line keeps climbing after the limit is passed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page, { sub: '1', email: 'me@gmail.com', name: 'Test User' })
  await page.clock.setFixedTime(new Date(2026, 11, 30, 12))
  await page.goto('/money/home')
  await expect(page.getByRole('link', { name: 'Spending overview' })).toBeVisible()
  await page.evaluate(
    (spends) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('exptracker-1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction(['budgets', 'transactions'], 'readwrite')
          const base = {
            version: 1,
            sync_state: 'synced',
            status: 'active',
            created_at: '2026-12-01T00:00:00.000Z',
            updated_at: '2026-12-01T00:00:00.000Z',
          }
          tx.objectStore('budgets').put({
            ...base,
            id: 'pace-budget',
            category_id: null,
            name: 'Total monthly budget',
            amount_minor: 9_000_000,
            currency: 'INR',
            period: 'monthly',
            period_start: '2026-12-01',
            period_end: null,
            alert_threshold_percent: 80,
            is_active: true,
          })
          for (const [day, rupees] of spends)
            tx.objectStore('transactions').put({
              ...base,
              id: `pace-${day}`,
              account_id: null,
              transfer_to_account_id: null,
              category_id: null,
              group_id: null,
              context: 'personal',
              transaction_type: 'expense',
              title: `Day ${day}`,
              long_description: null,
              merchant: null,
              amount_minor: rupees * 100,
              currency: 'INR',
              transaction_date: new Date(2026, 11, day, 9).toISOString(),
              notes: null,
              is_shared: false,
              split_method: null,
            })
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    SPENDS,
  )
  await page.reload()

  const chart = page.getByRole('img', { name: /^Cumulative spending compared/ })
  await expect(page.getByText('You · ₹15.10K over budget')).toBeVisible()
  await expect(page.getByText('Limit hit on Dec 21')).toBeVisible()
  const path = await chart.locator('path[fill="none"]').getAttribute('d')
  const heights = path!
    .split(/[ML]/)
    .slice(1)
    .map((point) => Number(point.split(',')[1]))
  expect(heights).toHaveLength(30)
  // Higher on the screen is a smaller y: every spend after the limit moves the line up.
  const after = [21, 22, 25, 28, 30].map((day) => heights[day - 1])
  for (let i = 1; i < after.length; i += 1) expect(after[i]).toBeLessThan(after[i - 1] - 1)
  // The 31 would run into Today on the 30th.
  await expect(chart.getByText('Today', { exact: true })).toBeVisible()
  await expect(chart.getByText('31', { exact: true })).toHaveCount(0)
  await chart.locator('xpath=..').screenshot({ path: test.info().outputPath('pace.png') })
})
