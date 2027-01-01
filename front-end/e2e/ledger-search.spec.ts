import { expect, test } from '@playwright/test'
import { fakeSignIn } from './helpers'
import { previousMonth, seedLedger } from './ledger'

test('the ledger is searched by title or amount, in this month or all of them', async ({
  page,
}) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.setViewportSize({ width: 360, height: 800 })
  await fakeSignIn(page)
  await page.goto('/money/transactions')
  // Purchase 1 to 40, for ₹10.00 to ₹10.39, all last month.
  await seedLedger(page, previousMonth(), 40)

  // Month, arrows, search and filter share the row without touching, whatever they say.
  const month = page.getByRole('button', { name: 'Choose month' })
  for (const filter of ['', '&filter=personal']) {
    await page.goto(`/money/transactions?month=2025-12${filter}`)
    for (const name of 'Dec Nov Oct Sep Aug Jul Jun May Apr Mar Feb Jan'.split(' ')) {
      await expect(month).toContainText(`${name} 2025`)
      for (const width of [360, 375, 390, 412]) {
        await page.setViewportSize({ width, height: 800 })
        const room = await month.evaluate(
          (el) => el.parentElement!.clientWidth - el.scrollWidth + 4,
        )
        expect(room, `${name} at ${width}${filter}`).toBeGreaterThanOrEqual(0)
      }
      await page.getByRole('button', { name: 'Previous month' }).click()
    }
  }
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/money/transactions')

  // One tap and you can type.
  const box = page.getByRole('textbox', { name: 'Title or amount' })
  await page.getByRole('button', { name: 'Search transactions' }).click()
  await expect(box).toBeFocused()
  await page.keyboard.type('purchase 2')
  const rows = page.getByRole('button', { name: /^Expense: Purchase/ })
  await expect(page.getByRole('status').filter({ hasText: '0 found' })).toBeVisible()
  await expect(rows).toHaveCount(0)
  await page.getByRole('button', { name: '11 more in other months' }).click()
  await expect(rows).toHaveCount(11)
  await expect(page.getByText('11 found in all months')).toBeVisible()

  // A number finds amounts, and the month row still works meanwhile.
  await page.getByRole('button', { name: 'Previous month' }).click()
  await box.fill('10.07')
  await expect(rows).toHaveCount(1)
  await expect(page).toHaveURL(/q=10\.07/)

  // Back from the transaction, the search is still there.
  await rows.click()
  await page.getByRole('link', { name: 'Back to Transactions' }).click()
  await expect(box).toHaveValue('10.07')
  await expect(rows).toHaveCount(1)

  // The cross in the box empties it to type again, and then closes it; so does the key's.
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(box).toBeFocused()
  await expect(rows).toHaveCount(40)
  await page.getByRole('button', { name: 'Close search box' }).click()
  await expect(box).not.toBeFocused()
  await page.getByRole('button', { name: 'Search transactions' }).click()
  await page.keyboard.type('10.07')
  await expect(rows).toHaveCount(1)
  await page.getByRole('button', { name: 'Close search', exact: true }).click()
  await expect(rows).toHaveCount(40)
  await expect(page).not.toHaveURL(/q=/)
  // Opened again, it starts empty.
  await page.getByRole('button', { name: 'Search transactions' }).click()
  await expect(box).toHaveValue('')
  await page.getByRole('button', { name: 'Close search', exact: true }).click()
  await expect(box).not.toBeFocused()
})
