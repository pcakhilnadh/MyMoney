import { expect, test } from '@playwright/test'
import { chooseCategory, chooseOption, fakeSignIn } from '../e2e/helpers'

const API = 'http://localhost:8001/api/v1/money'

test('local expense reaches the server, and a fresh device pulls it back', async ({
  page,
  browser,
}) => {
  const token = await fakeSignIn(page)
  await page.goto('/money/home')
  // signing in registers the profile; sync pushes seed data and later the expense
  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('link', { name: 'Add account' }).click()
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill('Everyday')
  await page.getByRole('button', { name: 'Add Account' }).click()
  await expect(page.getByRole('button', { name: 'Add payment account' })).toBeVisible()
  await page.goto('/expenses/new')
  await chooseOption(page, 'Paid from', 'Everyday')
  await page.getByPlaceholder('0').fill('120')
  await page.getByLabel('Title').fill('Synced coffee')
  await page.getByLabel('Merchant').fill('Amazon')
  await page.getByLabel('Long Description').fill('Coffee before work')
  await chooseCategory(page, 'Food & Dining')
  await page.getByRole('button', { name: 'Save Expense' }).click()
  await expect(page.getByText('Synced coffee')).toBeVisible()

  await page.goto('/personal')
  await expect(page.getByTestId('sync-state')).toHaveText('Everything is up to date', {
    timeout: 15_000,
  })
  await expect(page.getByText(/^Last synced /)).toBeVisible()

  // server has it
  const rows = await (
    await page.request.get(`${API}/transactions`, { headers: { Authorization: `Bearer ${token}` } })
  ).json()
  const synced = rows.find((r: { title: string }) => r.title === 'Synced coffee')
  expect(synced).toMatchObject({
    title: 'Synced coffee',
    merchant: 'Amazon',
    long_description: 'Coffee before work',
  })

  // a brand-new browser profile (empty local DB) pulls it down
  const ctx2 = await browser.newContext()
  const page2 = await ctx2.newPage()
  await fakeSignIn(page2)
  await page2.goto('/transactions')
  await expect(page2.getByText('Synced coffee')).toBeVisible({ timeout: 15_000 })
  await page2.goto('/expenses/new')
  await page2.getByLabel('Merchant').click()
  await expect(page2.getByRole('option', { name: 'Amazon', exact: true })).toBeVisible()
  await page2.goto('/transactions')

  // delete on device 2 propagates back to device 1
  await page2.getByRole('button', { name: /Expense: Synced coffee/ }).click()
  await page2.getByRole('button', { name: 'Delete transaction' }).click()
  await page2.getByRole('alertdialog').getByRole('button', { name: 'Delete transaction' }).click()
  await page.goto('/personal')
  await page.getByRole('button', { name: /^Sync (now|again)$/ }).click()
  await page.goto('/transactions')
  await expect(page.getByText('Synced coffee')).toHaveCount(0, { timeout: 15_000 })
})
