import { expect, test } from '@playwright/test'
import { chooseOption, fakeSignIn } from './helpers'

test('currency and transaction fields use the shared themed dropdowns', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page)

  await page.goto('/money/settings/accounts')
  await expect(page.getByRole('heading', { name: 'Payment Account' })).toBeVisible()
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await chooseOption(page, 'Account type', 'Credit Card')
  await expect(page.getByText(/Credit Limit/)).toBeVisible()

  await page.goto('/money/settings/currency')
  await page.getByLabel('Preferred currency').click()
  await expect(page.getByRole('option', { name: /USD/ })).toBeVisible()
  // Square, touching its field, and inside the app so it has the app's colours.
  const list = page.locator('[data-app="money"] .menu')
  await expect(list).toHaveCSS('border-radius', '0px')
  const field = page.getByRole('combobox', { name: 'Preferred currency' })
  await expect(field).toHaveCSS('border-radius', '0px')
  await expect
    .poll(async () => {
      const [above, below] = [(await field.boundingBox())!, (await list.boundingBox())!]
      const row = (await page.getByRole('option').first().boundingBox())!
      return [
        below.x - above.x,
        below.width - above.width,
        below.y - above.y - above.height,
        row.height - above.height,
      ].map((gap) => Math.abs(Math.round(gap)))
    })
    .toEqual([0, 0, 0, 0])
  // More than five choices can be searched, and choosing one closes the list.
  await page.getByPlaceholder('Search').fill('euro')
  await expect(page.getByRole('option')).toHaveText([/Euro/])
  await page.getByPlaceholder('Search').fill('zzz')
  await expect(page.getByText('No match')).toBeVisible()
  await page.getByPlaceholder('Search').fill('dollar')
  await page.getByRole('option', { name: /US Dollar/ }).click()
  await expect(list).toBeHidden()

  await page.goto('/money/expenses/new')
  const merchant = page.getByLabel('Merchant')
  await merchant.fill('New merchant')
  await expect(merchant).toHaveAttribute('aria-expanded', 'true')
  await expect(merchant).toHaveValue('New merchant')
})
