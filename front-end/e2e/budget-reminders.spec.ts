import { expect, test } from '@playwright/test'
import { fakeSignIn } from './helpers'

test('a new user is reminded to set a budget, then to allocate it', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.setViewportSize({ width: 390, height: 844 })
  await fakeSignIn(page, { sub: 'new-budget', email: 'new-budget@gmail.com', name: 'New User' })
  const bell = page.getByRole('button', { name: /^Notifications/ })
  const panel = page.getByRole('group', { name: 'Notifications' })
  const reminder = panel.getByRole('region', { name: 'My Money' }).getByRole('link')

  // Their budget may still be on its way to this phone, so nothing is said before the first sync.
  await page.goto('/money/home')
  await expect(page.getByText('No budget yet')).toBeVisible()
  await expect(bell).toHaveText('')
  await page.evaluate(() =>
    localStorage.setItem('exptracker.sync.last.new-budget', new Date().toISOString()),
  )
  await page.reload()

  // Opening it isn't enough: it stays until there is a budget.
  await expect(bell).toHaveText('1')
  await bell.click()
  await expect(reminder).toHaveText(/Set your monthly budget/)
  await page.waitForTimeout(500)
  await page.screenshot({ path: test.info().outputPath('set-budget.png') })
  await reminder.click()
  await expect(page).toHaveURL(/\/money\/budgets\/edit\?total=1$/)
  await expect(bell).toHaveText('1')
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('5000')
  await page.getByRole('button', { name: 'Save monthly budget' }).click()
  // Saved, it goes back to where the bell was opened.
  await expect(page).toHaveURL(/\/money\/home$/)

  // Next, one category.
  await bell.click()
  await expect(reminder).toHaveText(/Allocate your budget/)
  await page.waitForTimeout(500)
  await page.screenshot({ path: test.info().outputPath('allocate.png') })
  await reminder.click()
  await expect(page).toHaveURL(/\/money\/budgets\/allocate$/)
  await page.getByRole('button', { name: 'Set Food & Dining budget' }).click()
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('2000')
  await page.getByRole('button', { name: /^Save/ }).click()
  await expect(bell).toHaveText('')
})
