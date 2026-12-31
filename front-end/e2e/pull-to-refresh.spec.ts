import { expect, test, type Page } from '@playwright/test'
import { fakeSignIn } from './helpers'

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

/** One finger, as a phone reports it. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    })
  let at = { x: 0, y: 0 }
  return {
    down: async (x: number, y: number) => {
      at = { x, y }
      await send('touchStart', x, y)
    },
    drag: async (dx: number, dy: number) => {
      const from = at
      at = { x: from.x + dx, y: from.y + dy }
      for (let step = 1; step <= 12; step++)
        await send('touchMove', from.x + (dx * step) / 12, from.y + (dy * step) / 12)
    },
    up: () => send('touchEnd'),
  }
}

async function open(page: Page, path: string) {
  let pulls = 0
  let answer = () => {}
  let held: Promise<void> | null = null
  const user = {
    sub: '1',
    email: 'me@gmail.com',
    name: 'Test User',
    exp: Math.floor(Date.now() / 1000) + 3600,
  }
  await page.route('**/auth/refresh', (route) =>
    route.fulfill({ json: { access_token: 'test-token', token_type: 'bearer', user } }),
  )
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/auth/sessions', (route) => route.fulfill({ json: [] }))
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'member', entitlements: ['money'] } }),
  )
  await page.route('**/sync/money/push', (route) =>
    route.fulfill({ json: { accepted: [], conflicts: [] } }),
  )
  await page.route('**/sync/money/pull*', async (route) => {
    pulls += 1
    await held
    await route.fulfill({
      json: {
        categories: [],
        accounts: [],
        merchants: [],
        transactions: [],
        budgets: [],
        due_payments: [],
        groups: [],
        invitations: [],
        server_time: new Date().toISOString(),
      },
    })
  })
  await fakeSignIn(page)
  await page.goto(path)
  await expect.poll(() => pulls).toBeGreaterThan(0)
  await page.waitForTimeout(1500)
  return {
    pulls: () => pulls,
    hold: () => {
      held = new Promise<void>((resolve) => (answer = resolve))
    },
    release: () => {
      held = null
      answer()
    },
  }
}

const offset = (page: Page) =>
  page.locator('.pull-content').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42)
const settled = (page: Page) =>
  expect
    .poll(() => page.locator('.pull-content').evaluate((el) => (el as HTMLElement).style.transform))
    .toBe('')

test('a page stretches at its top, and refreshes only past the limit', async ({ page }, info) => {
  const server = await open(page, '/money/home')
  const before = server.pulls()
  const touch = await finger(page)
  const bar = page.locator('.top-bar-surface')
  const barAt = await bar.boundingBox()

  // A short pull says what would happen, follows less than the finger, and springs back.
  await touch.down(200, 300)
  await touch.drag(0, 90)
  await expect(page.getByText('Keep pulling to refresh')).toBeVisible()
  const short = await offset(page)
  expect(short).toBeGreaterThan(20)
  expect(short).toBeLessThan(64)
  expect(await bar.boundingBox()).toEqual(barAt)
  await page.screenshot({ path: info.outputPath('pull-1.png') })
  await touch.up()
  await settled(page)
  expect(server.pulls()).toBe(before)

  // Past the limit it can still be taken back.
  await touch.down(200, 300)
  await touch.drag(0, 220)
  await expect(page.getByText('Release to refresh')).toBeVisible()
  await page.waitForTimeout(350)
  await page.screenshot({ path: info.outputPath('pull-2.png') })
  await touch.drag(0, -160)
  await expect(page.getByText('Keep pulling to refresh')).toBeVisible()
  await touch.up()
  await settled(page)
  expect(server.pulls()).toBe(before)

  // Let go there, it syncs, without loading the page again.
  await page.evaluate(() => Object.assign(window, { stillHere: true }))
  server.hold()
  await touch.down(200, 300)
  await touch.drag(0, 220)
  await touch.up()
  await expect(page.getByText('Refreshing…')).toBeVisible()
  await expect.poll(server.pulls).toBeGreaterThan(before)
  await page.waitForTimeout(700)
  expect(await offset(page)).toBeCloseTo(56, 0)
  await page.screenshot({ path: info.outputPath('pull-3.png') })
  server.release()
  await expect(page.getByText('Up to date')).toBeVisible()
  await page.waitForTimeout(350)
  await page.screenshot({ path: info.outputPath('pull-4.png') })
  await settled(page)
  await expect(page.getByText('Up to date')).toHaveCount(0)
  expect(await page.evaluate(() => 'stillHere' in window)).toBe(true)
})

test('the bottom only stretches, and the middle of a page just scrolls', async ({ page }, info) => {
  const server = await open(page, '/money/settings')
  const touch = await finger(page)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const before = server.pulls()
  await touch.down(200, 600)
  await touch.drag(0, -220)
  expect(await offset(page)).toBeLessThan(-64)
  await expect(page.getByText(/refresh/i)).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('pull-5.png') })
  await touch.up()
  await settled(page)
  await page.waitForTimeout(1200)
  expect(server.pulls()).toBe(before)

  // Sideways is not a pull.
  await page.evaluate(() => window.scrollTo(0, 0))
  await touch.down(100, 400)
  await touch.drag(200, 40)
  expect(await offset(page)).toBe(0)
  await touch.up()

  // Neither is scrolling from within the page.
  await page.evaluate(() => {
    document.querySelector('main')!.style.paddingBottom = '2000px'
    window.scrollTo(0, 500)
  })
  await touch.down(200, 400)
  await touch.drag(0, 200)
  expect(await offset(page)).toBe(0)
  await touch.up()
})

test('without a connection it says so', async ({ page }) => {
  await open(page, '/money/home')
  const touch = await finger(page)
  await page.context().setOffline(true)
  await touch.down(200, 300)
  await touch.drag(0, 220)
  await touch.up()
  await expect(page.getByText('You’re offline')).toBeVisible()
  await settled(page)
})

test('every app and the shared pages have it', async ({ page }) => {
  await open(page, '/money/home')
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'owner', entitlements: ['money', 'food', 'plate'] } }),
  )
  await page.route('**/feedback?*', (route) => route.fulfill({ json: [] }))
  const touch = await finger(page)
  for (const path of [
    '/food/home',
    '/plate/today',
    '/personal/feedback',
    '/personal/dashboard',
    '/mcp',
  ]) {
    await page.goto(path)
    await expect(page.locator('.pull-content > *').first()).toBeVisible()
    await page.waitForTimeout(500)
    const form = page.locator('form.personal-fixed-action')
    const pinned = path === '/personal/feedback' ? await form.boundingBox() : null
    const top = async () => (await page.locator('.pull-content').boundingBox())!.y
    const before = await top()
    await touch.down(200, 200)
    await touch.drag(0, 220)
    await expect(page.getByText('Release to refresh'), path).toBeVisible()
    expect((await top()) - before, path).toBeGreaterThan(64)
    if (pinned) expect(await form.boundingBox()).toEqual(pinned)
    await touch.drag(0, -200)
    await touch.up()
    await settled(page)
  }
})

test('signed out, the FAQ only stretches', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.goto('/mcp')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const touch = await finger(page)
  await touch.down(200, 200)
  await touch.drag(0, 220)
  expect(await offset(page)).toBeGreaterThan(64)
  await expect(page.getByText('Release to refresh')).toHaveCount(0)
  await touch.up()
  await settled(page)
})
