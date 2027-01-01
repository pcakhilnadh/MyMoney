import { expect, test, type Locator, type Page } from '@playwright/test'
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

/** Home on 30 December, over budget since the 21st. */
async function openMonth(page: Page) {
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
  return page.getByRole('slider', { name: 'Spending so far, by day of the month' })
}

test('Home shows today in its week, and tapping it opens the ledger', async ({ page }) => {
  await openMonth(page)
  const today = page.getByRole('button', { name: 'Spent today: ₹1.9K. Open the ledger' })
  // Wednesday 30 December, in a week from Sunday to Saturday.
  await expect(today).toContainText('SMTWTFS')
  await expect(today.locator('.spend-week [data-today]')).toHaveText('W')
  await expect(today.locator('[data-ahead]')).toHaveCount(3)
  // Nothing was spent last month, so there is nothing to compare with.
  await expect(page.getByRole('group', { name: /^Compared with last month/ })).toHaveCount(0)
  await today.click()
  await expect(page).toHaveURL(/\/money\/transactions$/)
})

test('the icons of the ledger are coloured by the kind of transaction', async ({ page }) => {
  await openMonth(page)
  // The same spends, three of them turned into the other kinds.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('exptracker-1')
        opening.onerror = () => reject(opening.error)
        opening.onsuccess = () => {
          const change = opening.result.transaction('transactions', 'readwrite')
          const rows = change.objectStore('transactions')
          for (const [id, transaction_type] of [
            ['pace-28', 'income'],
            ['pace-25', 'refund'],
            ['pace-22', 'transfer'],
          ]) {
            const row = rows.get(id)
            row.onsuccess = () => rows.put({ ...row.result, transaction_type })
          }
          change.onerror = () => reject(change.error)
          change.oncomplete = () => {
            opening.result.close()
            resolve()
          }
        }
      }),
  )
  await page.reload()
  const [out, back, moved] = ['rgb(255, 181, 112)', 'rgb(74, 227, 181)', 'rgb(185, 164, 255)']
  for (const path of ['/money/home', '/money/transactions']) {
    await page.goto(path)
    for (const [name, color] of [
      ['Expense: Day 30', out],
      ['Income: Day 28', back],
      ['Refund: Day 25', back],
      ['Transfer: Day 22', moved],
    ]) {
      const row = page.getByRole('button', { name: new RegExp(`^${name}`) })
      await expect(row.locator('.page-tile')).toHaveCSS('color', color)
      // The colours say which way it went, so the amount has no sign.
      await expect(row.locator('.money')).toHaveText(/^₹/)
    }
  }
})

test('the ledger keeps its place while switching months and filters', async ({ page }) => {
  await openMonth(page)
  await page.setViewportSize({ width: 360, height: 780 })
  await page.getByRole('link', { name: 'Ledger' }).click()
  const summary = page.getByRole('group', { name: 'Monthly transaction summary' })
  const month = page.getByRole('button', { name: 'Choose month' })
  const top = async () => (await month.boundingBox())!.y
  await expect(summary).toContainText('₹15.1K over budget')
  const before = await top()
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(summary).toContainText('₹90K left')
  expect(await top()).toBe(before)
  await page.getByRole('button', { name: 'Next month' }).click()
  await page.getByRole('button', { name: 'Filter transactions' }).click()
  await page.getByRole('menuitemradio', { name: 'Groups' }).click()
  await expect(summary).toContainText('0% of budget')
  expect(await top()).toBe(before)
})

test('the pace line keeps climbing after the limit is passed', async ({ page }) => {
  const chart = await openMonth(page)
  await expect(page.getByText('You · ₹15.10K over budget')).toBeVisible()
  await expect(page.getByText('Limit hit on Dec 21')).toBeVisible()
  const path = await chart.locator('path[data-line="month"]').getAttribute('d')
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

/** Where a day sits on the screen: the 1st at the left edge of the plot, the 31st at the right. */
async function spot(chart: Locator, day: number) {
  const box = (await chart.boundingBox())!
  return { x: box.x + ((6 + ((day - 1) / 30) * 322) / 340) * box.width, y: box.y + box.height / 2 }
}

test('hovering or using the keys goes back to an earlier day, and leaving returns to today', async ({
  page,
}) => {
  const chart = await openMonth(page)
  await chart.scrollIntoViewIfNeeded()
  const card = chart.locator('xpath=..')
  const today = 'You · ₹15.10K over budget'
  await expect(card).toContainText(today)

  const tenth = await spot(chart, 10)
  await page.mouse.move(tenth.x, tenth.y)
  await expect(chart).toHaveAttribute('aria-valuenow', '10')
  await expect(card).toContainText('₹39.00K spent')
  await expect(card).toContainText('Dec 10')
  await expect(card).toContainText('₹3.90K') // a day, by then
  await expect(card).toContainText('Limit by Dec 24') // still only a projection
  await expect(card).not.toContainText(today)
  await page.waitForTimeout(250)
  await card.screenshot({ path: test.info().outputPath('pace-10.png') })

  const after = await spot(chart, 22)
  await page.mouse.move(after.x, after.y)
  await expect(card).toContainText('₹98.50K spent')
  await expect(card).toContainText('Limit hit on Dec 21')

  await page.mouse.move(5, 5)
  await expect(card).toContainText(today)
  await expect(chart).toHaveAttribute('aria-valuenow', '30')

  await chart.focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(chart).toHaveAttribute('aria-valuetext', /^Dec 28: ₹1\.03L spent/)
  await page.keyboard.press('Escape')
  await expect(card).toContainText(today)
})

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true })

  test('swiping moves through the days, and tapping elsewhere returns to today', async ({
    page,
  }) => {
    const chart = await openMonth(page)
    await chart.evaluate((element) => element.scrollIntoView({ block: 'center' }))
    const card = chart.locator('xpath=..')
    const input = await page.context().newCDPSession(page)
    const swipe = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
      await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
      for (let i = 1; i <= 12; i += 1) {
        const x = from.x + ((to.x - from.x) * i) / 12
        const y = from.y + ((to.y - from.y) * i) / 12
        await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
      }
      await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }

    await swipe(await spot(chart, 25), await spot(chart, 13))
    await expect(card).toContainText('₹51.00K spent')
    await expect(chart).toHaveAttribute('aria-valuenow', '13') // stays after lifting the finger

    const eighth = await spot(chart, 8)
    await page.touchscreen.tap(eighth.x, eighth.y)
    await expect(card).toContainText('₹39.00K spent')
    await page.getByText('Spend vs. pace').tap()
    await expect(card).toContainText('You · ₹15.10K over budget')

    // An up-down swipe on the chart scrolls the page and leaves the day alone.
    const before = await page.evaluate(() => window.scrollY)
    const middle = await spot(chart, 15)
    await swipe(middle, { x: middle.x, y: middle.y - 150 })
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 50)
    await expect(chart).toHaveAttribute('aria-valuenow', '30')
  })
})
