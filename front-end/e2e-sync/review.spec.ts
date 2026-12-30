import { expect, test, type Page } from '@playwright/test'
import { chooseCategory, chooseOption, fakeSignIn } from '../e2e/helpers'

const API = 'http://localhost:8001/api'

/** Calls the test API as this user, the way an assistant or another phone would. */
function caller(page: Page, token: string) {
  const headers = { Authorization: `Bearer ${token}` }
  return {
    list: async (path: string) =>
      (await page.request.get(`${API}/v1/money/${path}`, { headers })).json(),
    suggest: async (data: object) => {
      const response = await page.request.post(`${API}/test/suggest`, { headers, data })
      expect(response.ok(), await response.text()).toBe(true)
    },
  }
}

test('assistant suggestions wait for review, then reach the books or disappear', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const token = await fakeSignIn(page, {
    sub: 'review-user',
    email: 'review@gmail.com',
    name: 'Review User',
  })
  const server = caller(page, token)
  await page.goto('/money/settings/accounts')
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill('Everyday')
  await page.getByRole('button', { name: 'Add Account' }).click()
  await expect(page.getByRole('button', { name: 'Add payment account' })).toBeVisible()
  await page.getByRole('link', { name: 'Add expense' }).click()
  await chooseOption(page, 'Paid from', 'Everyday')
  await page.getByLabel('Amount').fill('400')
  await page.getByLabel('Title').fill('Team lunch')
  await chooseCategory(page, 'Food & Dining')
  await page.getByRole('button', { name: 'Save Expense' }).click()
  await expect(page.getByText('Team lunch')).toBeVisible()
  await expect.poll(async () => (await server.list('transactions')).length).toBe(1)

  const [lunch] = await server.list('transactions')
  const values = {
    transaction_type: 'expense',
    account_id: lunch.account_id,
    category_id: lunch.category_id,
    transaction_date: new Date().toISOString(),
  }
  await server.suggest({
    action: 'add',
    values: { ...values, title: 'Metro card', amount_minor: 20_000 },
  })
  await server.suggest({
    action: 'add',
    values: { ...values, title: 'Lunch again', amount_minor: 40_000 },
  })
  await server.suggest({
    action: 'edit',
    transaction_id: lunch.id,
    values: { amount_minor: 45_000, title: 'Team lunch at Cafe' },
  })

  // The reminder shows on Home and in the ledger, and nothing counts yet.
  await page.goto('/money/home')
  const reminder = page.getByRole('link', { name: /3 suggestions to review/ })
  await expect(reminder).toBeVisible()
  await page.getByRole('link', { name: 'Ledger' }).click()
  await expect(reminder).toBeVisible()
  await expect(page.getByText('Metro card')).toHaveCount(0)
  await page.waitForTimeout(400)
  await page.screenshot({ path: test.info().outputPath('review-reminder.png') })
  await reminder.click()

  // The same list as the ledger, without totals, as none of it counts.
  await expect(page.getByRole('heading', { name: 'Review' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Expense: Team lunch at Cafe/ })).toContainText(
    'Change',
  )
  await expect(page.getByRole('button', { name: /Expense: Lunch again/ })).toContainText(
    'Duplicate?',
  )
  await expect(page.getByLabel(/^Net spend/)).toHaveCount(0)
  await page.waitForTimeout(400)
  await page.screenshot({ path: test.info().outputPath('review-1.png') })

  // The ledger's own details view and editor, corrected before confirming.
  await page.getByRole('button', { name: /Expense: Metro card/ }).click()
  await expect(page.getByText('Claude wants to add this')).toBeVisible()
  await expect(page.getByText('Everyday', { exact: true })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('review-2.png'), fullPage: true })
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await expect(page.getByLabel('Title')).toHaveValue('Metro card')
  await expect(page.getByLabel('Amount')).toHaveValue('200.00')
  await expect(page.getByRole('button', { name: 'Confirm' })).toHaveCount(0)
  await page.getByLabel('Title').fill('Metro card top-up')
  await page.getByLabel('Amount').fill('250')
  await page.getByRole('button', { name: 'Transportation', exact: true }).click()
  await page.screenshot({ path: test.info().outputPath('review-3.png'), fullPage: true })
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('heading', { name: 'Metro card top-up' })).toBeVisible()
  await expect(page.getByText('Transportation', { exact: true })).toBeVisible()
  expect(await server.list('transactions')).toHaveLength(1) // saved on the suggestion only
  await page.getByRole('button', { name: 'Confirm' }).click()

  // Each answer returns to the list. The rest is done offline.
  await expect(page.getByRole('button', { name: /Expense: Lunch again/ })).toBeVisible()
  await expect.poll(async () => (await server.list('transactions')).length).toBe(2)
  await page.context().setOffline(true)
  await page.getByRole('button', { name: /Expense: Lunch again/ }).click()
  await expect(page.getByText('You may already have this: Team lunch')).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await page.getByRole('button', { name: /Expense: Team lunch at Cafe/ }).click()
  const changes = page.getByLabel('What changes')
  await expect(changes).toContainText('₹400.00 → ₹450.00')
  await expect(changes).toContainText('Team lunch → Team lunch at Cafe')
  await page.screenshot({ path: test.info().outputPath('review-4.png'), fullPage: true })
  await page.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByText('Nothing to review.')).toBeVisible()

  await page.getByRole('link', { name: 'Ledger' }).click()
  await expect(page.getByRole('button', { name: /Expense: Metro card/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Expense: Team lunch at Cafe/ })).toContainText(
    '450',
  )
  await expect(page.getByText('Lunch again')).toHaveCount(0)
  await expect(reminder).toHaveCount(0)
  expect(await server.list('suggestions')).toHaveLength(2)
  await page.context().setOffline(false)
  await expect.poll(async () => (await server.list('suggestions')).length).toBe(0)
  expect(await server.list('transactions')).toHaveLength(2)

  // What the assistant added says so, also after an edit; what it only changed does not.
  const tag = page.getByText('Added by AI · Claude')
  await page.getByRole('button', { name: /Expense: Metro card/ }).click()
  await expect(tag).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('added-by.png'), fullPage: true })
  await page.getByRole('button', { name: 'Edit transaction' }).click()
  await page.getByLabel('Long Description').fill('Monthly pass')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Monthly pass')).toBeVisible()
  await expect(tag).toBeVisible()
  await page.getByRole('link', { name: 'Ledger' }).click()
  await page.getByRole('button', { name: /Expense: Team lunch at Cafe/ }).click()
  await expect(page.getByRole('heading', { name: 'Team lunch at Cafe' })).toBeVisible()
  await expect(tag).toHaveCount(0)
  await page.getByRole('link', { name: 'Ledger' }).click()

  // A change made on the phone, still unsent, wins over an older suggestion.
  await server.suggest({ action: 'delete', transaction_id: lunch.id })
  await page.goto('/money/review')
  const remove = page.getByRole('button', { name: /Expense: Team lunch at Cafe/ })
  await expect(remove).toContainText('Delete')
  await page.route('**/sync/money/push', (route) => route.abort())
  await page.getByRole('link', { name: 'Ledger' }).click()
  await page.getByRole('button', { name: /Expense: Team lunch at Cafe/ }).click()
  await page.getByRole('button', { name: 'Edit transaction' }).click()
  await page.getByLabel('Long Description').fill('Changed on the phone')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Changed on the phone')).toBeVisible()
  await page.getByRole('link', { name: 'Ledger' }).click()
  await page.getByRole('link', { name: /1 suggestion to review/ }).click()
  await remove.click()
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0)
  await expect(page.getByText('This transaction has changed since')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Confirm' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByText('Nothing to review.')).toBeVisible()
  await page.unroute('**/sync/money/push')
  await page.getByRole('link', { name: 'Ledger' }).click()
  await page.getByRole('button', { name: /Expense: Team lunch at Cafe/ }).click()
  await expect(page.getByText('Changed on the phone')).toBeVisible()
})
