import { expect, test } from '@playwright/test'
import { fakeSignIn, grantFullAccess } from './helpers'
import { previousMonth, seedLedger } from './ledger'

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 })
  await page.route('**/api/**', (route) => route.abort())
  await fakeSignIn(page)
  await grantFullAccess(page)
})

test('every titled screen has the same bar, and home screens have none', async ({ page }) => {
  const bar = page.locator('main .page-bar')
  for (const [path, title, inner] of [
    ['/money/transactions', 'Transactions', false],
    ['/money/budgets', 'Budgets', false],
    ['/money/settings/accounts', 'Payment accounts', true],
    ['/money/groups', 'Groups', true],
    ['/food/add', 'Log meal', false],
    ['/plate/kitchens', 'Kitchens', false],
    ['/personal/feedback', 'Feedback', true],
    ['/privacy', 'Privacy policy', true],
  ] as const) {
    await page.goto(path)
    await expect(bar.getByRole('heading', { level: 1 })).toHaveText(title)
    await expect(bar.getByRole('link', { name: /^Back/ })).toHaveCount(inner ? 1 : 0)
    const [barBox, topBox] = [await bar.boundingBox(), await page.locator('main').boundingBox()]
    expect([barBox!.x, barBox!.width]).toEqual([topBox!.x, topBox!.width])
  }
  for (const path of ['/money/home', '/food/home', '/plate/today']) {
    await page.goto(path)
    await expect(page.getByRole('main')).toBeVisible()
    await expect(bar).toHaveCount(0)
    // The same waves and sheet as every other screen.
    await expect(page.locator('main .page-waves')).toBeVisible()
    await expect(page.locator('main .page-sheet')).toBeVisible()
  }
})

test('the top of a home stays while the content slides over it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 })
  // With something logged, so that My Money's home is long enough to scroll.
  await page.goto('/money/home')
  await expect(page.getByText('No transactions yet')).toBeVisible()
  await seedLedger(page, previousMonth(), 6)
  for (const path of ['/money/home', '/food/home']) {
    await page.goto(path)
    const [top, sheet] = [page.locator('main .page-top'), page.locator('main .page-sheet')]
    await expect(top.locator('section')).toBeVisible()
    const before = (await sheet.boundingBox())!.y
    await expect
      .poll(async () => {
        // Again until the page is long enough: its cards may still be loading.
        await page.evaluate(() => window.scrollTo(0, 120))
        return (await sheet.boundingBox())!.y
      })
      .toBeCloseTo(before - 120, 0)
    expect((await top.boundingBox())!.y).toBeCloseTo(68, 0)
    // What the sheet covers can't be seen or tapped.
    const covered = await sheet.evaluate((el) => {
      const box = el.getBoundingClientRect()
      return !!document.elementFromPoint(box.x + box.width / 2, box.y + 10)?.closest('.page-sheet')
    })
    expect(covered).toBe(true)
  }
})

test('the title bar shrinks and stays while scrolling, under any sheet', async ({ page }) => {
  await page.goto('/money/settings/categories')
  const title = page.getByRole('heading', { name: 'Categories', level: 1 })
  const add = page.getByRole('button', { name: 'Add category' })
  await expect(title).toBeVisible()
  await expect(page.getByText('Miscellaneous')).toBeAttached()
  const size = () => title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
  const before = await size()
  await page.evaluate(() => window.scrollTo(0, 600))
  await expect.poll(size).toBeLessThan(before)
  // Right under the app's own bar, with its button still there to tap.
  const top = (await page.locator('main .page-bar').boundingBox())!.y
  expect(top).toBeCloseTo(68, 0)
  await expect(add).toBeInViewport()

  await page.goto('/money/budgets')
  await page.getByRole('button', { name: 'Export' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  const covered = await page.evaluate(() => {
    const box = document.querySelector('.page-bar button')!.getBoundingClientRect()
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    return !hit?.closest('.page-bar')
  })
  expect(covered).toBe(true)
})
