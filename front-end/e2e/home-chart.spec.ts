import { expect, test } from '@playwright/test'
import { fakeSignIn } from './helpers'
import { seedLedger } from './ledger'

test('Home shows the last 6 months from the first transaction on, also an old one', async ({
  page,
}) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page)
  await page.goto('/money/home')
  await expect(page.getByText('No transactions yet')).toBeVisible()
  const chart = page.getByRole('group', { name: 'Last 6 months spending by month' })
  await expect(chart).toHaveCount(0)

  // Older than the chart's months: its arrows lead there.
  await seedLedger(page, '2025-03', 1)
  await page.reload()
  await expect(chart).toBeVisible()
})
