import { expect, test, type Page } from '@playwright/test'
import { fakeSignIn } from './helpers'

const NAME = 'Travel (budget test)'
const NAME_RE = NAME.replace(/[()]/g, '\\$&')

/** A category with one big trip this month, written straight into the local store. */
async function seedTrip(page: Page, month: string) {
  await page.evaluate(
    ({ month, name }) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('exptracker-1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const tx = db.transaction(['accounts', 'categories', 'transactions'], 'readwrite')
          const stamp = new Date().toISOString()
          const base = {
            version: 1,
            sync_state: 'synced',
            status: 'active',
            created_at: stamp,
            updated_at: stamp,
          }
          tx.objectStore('accounts').put({
            ...base,
            id: 'acc-budget',
            name: 'Budget test',
            account_type: 'cash',
            currency: 'INR',
            opening_balance: 0,
            credit_limit: null,
            is_default: false,
          })
          tx.objectStore('categories').put({
            ...base,
            id: 'cat-travel-test',
            name,
            icon: 'tag',
            color: null,
            transaction_type: 'expense',
            is_system: false,
            is_hidden: false,
          })
          tx.objectStore('transactions').put({
            ...base,
            id: 'tx-trip',
            account_id: 'acc-budget',
            transfer_to_account_id: null,
            category_id: 'cat-travel-test',
            group_id: null,
            context: 'personal',
            transaction_type: 'expense',
            title: 'Flights to Goa',
            long_description: null,
            merchant: null,
            // ₹50,000: five times a ₹10,000 monthly figure.
            amount_minor: 5_000_000,
            currency: 'INR',
            transaction_date: `${month}-01T09:00:00.000Z`,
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
    { month, name: NAME },
  )
}

test('a monthly budget is judged on the month, and × 12 on the year', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page)
  await page.goto('/money/budgets')
  const now = new Date()
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  await seedTrip(page, month)
  await page.reload()

  // Budgets is in the bottom nav; Groups moved to My Money settings.
  const nav = page.getByRole('navigation', { name: 'My Money navigation' })
  await expect(nav.getByRole('link', { name: 'Budgets', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(nav.getByRole('link', { name: 'Groups', exact: true })).toHaveCount(0)
  await nav.getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Groups' })).toHaveAttribute('href', '/money/groups')
  await nav.getByRole('link', { name: 'Budgets', exact: true }).click()

  // The monthly total.
  // With no budget yet, the overview card only asks for one.
  await expect(page.getByRole('heading', { name: 'Set your budget' })).toBeVisible()
  await expect(page.getByText('at this pace')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Add budget' })).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('set-budget.png'), fullPage: true })
  await page.getByRole('button', { name: 'Set budget' }).click()
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('100000')
  await expect(page.getByText('₹12,00,000.00', { exact: true })).toBeVisible()
  const split = page.getByRole('region', { name: 'Split across categories' })
  await expect(split).toContainText('Allocated to 0 categories₹0.00')
  await expect(split).toContainText('Unallocated₹1,00,000.00')
  await page.getByRole('button', { name: 'Save monthly budget' }).click()
  await expect(page).toHaveURL(/\/money\/budgets$/)

  // Once set, the card shows the overview, and Modify budget changes the amount.
  await expect(page.getByRole('heading', { name: 'Set your budget' })).toHaveCount(0)
  await expect(page.getByText('at this pace')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Modify budget' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Allocate', exact: true })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('overview.png'), fullPage: true })

  // With a budget set, the top of Home opens Budgets.
  await page.goto('/money/home')
  const headline = page.getByRole('link', { name: 'Spending overview' })
  await expect(headline).toContainText('Safe to spend')
  await headline.getByText('Safe to spend').click()
  await expect(page).toHaveURL(/\/money\/budgets$/)

  // Insights wait until a category has a budget, and lead to setting one.
  await expect(page.getByText('to see your insights')).toBeVisible()
  await expect(page.getByText('No-spend days')).toHaveCount(0)
  await page.getByRole('button', { name: 'Year', exact: true }).click()
  await expect(page.getByText('to see your insights')).toBeVisible()
  await page.getByRole('button', { name: 'Month', exact: true }).click()

  // Allocate: the trip shows as spent without a budget, apart from untouched categories.
  await page.getByRole('button', { name: 'Allocate to categories' }).click()
  await expect(page).toHaveURL(/\/money\/budgets\/allocate/)
  await expect(page.getByRole('heading', { name: 'Allocate', level: 1 })).toBeVisible()
  await expect(page.getByRole('tab')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Export' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Budgets', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByText('Left to allocate', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'No budget' }).getByText('Shopping', { exact: true }),
  ).toBeVisible()
  await page
    .getByRole('region', { name: 'Spent, not allocated' })
    .getByRole('button', { name: `Set ${NAME} budget` })
    .click()
  // Only a monthly amount; the yearly budget is × 12 and can't be edited.
  await expect(page.getByRole('button', { name: 'Yearly', exact: true })).toHaveCount(0)
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('10000')
  await expect(page.getByText('₹1,20,000.00', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Save budget' }).click()
  const allocated = page.getByRole('region', { name: 'Allocated' })
  await expect(allocated.getByText('₹1.2L a year · 10% of total')).toBeVisible()
  await expect(page.getByText('₹90K', { exact: true })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('allocate.png'), fullPage: true })

  // The monthly budget is only changed from Budgets, where its page shows the split.
  await expect(page.getByRole('button', { name: /(Set|Modify) budget$/ })).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to Budgets' }).click()
  await page.getByRole('button', { name: 'Modify budget' }).click()
  await expect(split).toContainText('Allocated to 1 category₹10,000.00')
  await expect(split).toContainText('Unallocated₹90,000.00')
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('5000')
  await expect(split).toContainText('Over-allocated by₹5,000.00')
  await page.screenshot({ path: test.info().outputPath('edit-budget.png'), fullPage: true })
  await page.goBack()
  await page.getByRole('button', { name: 'Modify allocation' }).click()

  // Allocate, year: the plan × 12 next to the year's spend; edits are yearly, saved monthly.
  const periodToggle = page.getByRole('group', { name: 'Budget period' })
  await periodToggle.getByRole('button', { name: 'Year' }).click()
  await expect(page.getByRole('heading', { name: 'Yearly plan' })).toBeVisible()
  await expect(page.getByText('₹10.8L', { exact: true })).toBeVisible()
  await expect(page.getByText('₹50K spent this year', { exact: true })).toBeVisible()
  await expect(allocated.getByText('₹10K a month · 10% of total', { exact: false })).toBeVisible()
  await allocated.getByRole('button', { name: `Edit ${NAME} budget` }).click()
  const yearlyField = page.getByRole('textbox', { name: 'Yearly budget' })
  await expect(yearlyField).toHaveValue('120000')
  // ₹1,00,000 a year is saved as ₹8,333.34 a month (rounded up to the paisa).
  await yearlyField.fill('100000')
  await expect(page.getByText('₹8,333.34', { exact: true })).toBeVisible()
  await yearlyField.fill('120000')
  await expect(page.getByText('₹10,000.00', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Save budget' }).click()
  await page.screenshot({ path: test.info().outputPath('allocate-year.png'), fullPage: true })
  await periodToggle.getByRole('button', { name: 'Month' }).click()
  await expect(allocated.getByText('₹1.2L a year · 10% of total')).toBeVisible()

  // Back on Budgets, month: ₹50K against ₹10K is over for the month.
  await page.getByRole('link', { name: 'Back to Budgets' }).click()
  await expect(page.getByRole('heading', { name: 'Budgets', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Modify allocation' })).toBeVisible()
  const periods = page.getByRole('group', { name: 'Budget period' })
  await expect(periods.getByRole('button', { name: 'Month' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(
    page
      .getByRole('region', { name: 'Over allocation' })
      .getByRole('link', { name: new RegExp(`^${NAME_RE}: ₹50K spent, ₹40K over ₹10K$`) }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: /Yearly/ })).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('month.png'), fullPage: true })

  // Budget, year: the same cards, and within the ₹1.2L yearly budget.
  await periods.getByRole('button', { name: 'Year' }).click()
  await expect(
    page.getByRole('heading', { name: String(now.getFullYear()), exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Insights' })).toBeVisible()
  await expect(page.getByText('to see your insights')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: "Where it's going" })).toBeVisible()
  const cards = await page.getByRole('heading', { level: 2 }).allTextContents()
  expect(cards.indexOf("Where it's going")).toBeLessThan(cards.indexOf('Insights'))
  const row = page.getByRole('link', {
    name: new RegExp(`^${NAME_RE}: ₹50K spent, ₹70K left of ₹1\\.2L$`),
  })
  await expect(row).toBeVisible()
  await expect(row).toHaveAttribute('href', new RegExp(`year=${now.getFullYear()}$`))
  await page.waitForTimeout(300)
  await page.screenshot({ path: test.info().outputPath('year.png'), fullPage: true })
  await row.click()

  // The category page: pick this month and see the transaction behind its number.
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible()
  const overview = page.locator('dl').filter({ hasText: 'Monthly budget' })
  await expect(overview).toContainText('Monthly budget₹10K')
  await expect(overview).toContainText('Yearly budget₹1.2L')
  await expect(overview).toContainText('₹40K over')
  await expect(overview).toContainText(`Spent in ${now.getFullYear()}₹50K`)
  await expect(overview).toContainText('₹70K left')
  const monthButton = page.getByRole('group', { name: 'Months' }).getByRole('button', {
    name: new RegExp(`^${now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}:`),
  })
  await monthButton.click()
  await expect(monthButton).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Flights to Goa')).toBeVisible()
  await expect(
    page.getByRole('heading', {
      name: `Overview · ${now.toLocaleDateString('en-IN', { month: 'long' }).slice(0, 3)} ${now.getFullYear()}`,
    }),
  ).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: test.info().outputPath('category.png'), fullPage: true })

  // Pick January: the overview follows it (the trip is later in the year).
  if (now.getMonth() > 0) {
    await page
      .getByRole('group', { name: 'Months' })
      .getByRole('button', { name: new RegExp(`^January ${now.getFullYear()}:`) })
      .click()
    await expect(
      page.getByRole('heading', { name: `Overview · Jan ${now.getFullYear()}` }),
    ).toBeVisible()
    await expect(overview).toContainText('Spent in Jan₹0')
    await expect(overview).toContainText(`Spent in ${now.getFullYear()} by Jan₹0`)
    await expect(page.getByText('Flights to Goa')).toHaveCount(0)
  }
})

test('export offers a year, this month or three months', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page, { sub: 'export-options', email: 'export-options@gmail.com', name: 'Eva' })
  await page.goto('/money/budgets')
  const dialog = page.getByRole('dialog', { name: 'Export budget report' })
  const exportButton = page.getByRole('button', { name: 'Export' })

  // The report needs a budget and an allocated category, so it leads to whatever is missing.
  await exportButton.click()
  await expect(dialog.getByText('Set your monthly budget')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'View report' })).toHaveCount(0)
  await page.waitForTimeout(400)
  await page.screenshot({ path: test.info().outputPath('export-setup.png') })
  await dialog.getByRole('button', { name: 'Set budget' }).click()
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('5000')
  await page.getByRole('button', { name: 'Save monthly budget' }).click()
  await expect(page).toHaveURL(/\/money\/budgets$/)
  await exportButton.click()
  await expect(dialog.getByText('Done')).toHaveCount(1)
  await expect(dialog.getByRole('button', { name: 'Set budget' })).toHaveCount(0)
  await page.waitForTimeout(400)
  await page.screenshot({ path: test.info().outputPath('export-setup-half.png') })
  await dialog.getByRole('button', { name: 'Allocate' }).click()
  await expect(page).toHaveURL(/\/money\/budgets\/allocate$/)
  // Already there, it only closes.
  await exportButton.click()
  await dialog.getByRole('button', { name: 'Allocate' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Set Food & Dining budget' }).click()
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('2000')
  await page.getByRole('button', { name: 'Save budget' }).click()

  await exportButton.click()
  const status = dialog.getByRole('status')
  const view = dialog.getByRole('button', { name: 'View report' })
  const year = new Date().getFullYear()
  await expect(dialog.getByRole('radio', { name: 'Calendar year' })).toBeChecked()
  await expect(status).toContainText(`Report covers 1 Jan ${year} to`)
  // Fixed to the bottom edge, across the full width.
  await expect
    .poll(async () => {
      const box = (await dialog.boundingBox())!
      return [box.x, box.width, Math.round(box.y + box.height)]
    })
    .toEqual([0, 390, 844])
  await page.screenshot({ path: test.info().outputPath('export.png') })

  await expect(dialog.getByRole('radio')).toHaveCount(3)
  await expect(dialog.getByText('Choose dates')).toHaveCount(0)
  const first = (monthsBack: number) =>
    new Date(year, new Date().getMonth() - monthsBack, 1).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  await dialog.getByText('Last 3 months').click()
  await expect(status).toContainText(`Report covers ${first(2)} to`)
  await dialog.getByText('This month').click()
  await expect(status).toContainText(`Report covers ${first(0)} to`)

  // No server: it says so and stays open.
  await page.context().setOffline(true)
  await view.click()
  await expect(dialog.getByRole('alert')).toContainText('You’re offline')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Export' })).toBeFocused()
})
