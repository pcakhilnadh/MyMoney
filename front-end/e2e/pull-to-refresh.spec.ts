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
  return { pulls: () => pulls }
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

  // Let go there, the app loads again.
  await page.evaluate(() => Object.assign(window, { stillHere: true }))
  await touch.down(200, 300)
  await touch.drag(0, 220)
  await touch.up()
  await expect(page.getByText('Refreshing…')).toBeVisible()
  expect(server.pulls()).toBe(before)
  await page.screenshot({ path: info.outputPath('pull-3.png') })
  await page.waitForFunction(() => !('stillHere' in window))
  await expect(page.getByRole('link', { name: 'Spending overview' })).toBeVisible()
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

/** Makes the page long, and notes how far its content is ever moved. */
async function long(page: Page) {
  await page.evaluate(() => {
    document.querySelector('main')!.style.paddingBottom = '2000px'
    const seen = Object.assign(window, { seen: { low: 0, high: 0, message: false } }).seen
    const content = document.querySelector('.pull-content')!
    const look = () => {
      const y = new DOMMatrix(getComputedStyle(content).transform).m42
      seen.low = Math.min(seen.low, y)
      seen.high = Math.max(seen.high, y)
      seen.message ||= document.querySelector('.pull-pill') !== null
      requestAnimationFrame(look)
    }
    look()
  })
}
const seen = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { seen: { low: number; high: number; message: boolean } }).seen,
  )

test('a swipe that reaches an end midway stretches, without refreshing', async ({ page }) => {
  await open(page, '/money/home')
  await long(page)
  const touch = await finger(page)
  await page.evaluate(() => {
    Object.assign(window, { stillHere: true })
    window.scrollTo(0, 120)
  })
  await touch.down(200, 200)
  await touch.drag(0, 480)
  expect(await offset(page)).toBeGreaterThan(64)
  await touch.up()
  await settled(page)
  await page.waitForTimeout(800)
  expect((await seen(page)).message).toBe(false)
  expect(await page.evaluate(() => 'stillHere' in window)).toBe(true)
})

test('a finger that first drifts sideways still pulls', async ({ page }) => {
  await open(page, '/money/home')
  const touch = await finger(page)
  await touch.down(200, 300)
  await touch.drag(3, 0)
  await touch.drag(10, 100)
  expect(await offset(page)).toBeGreaterThan(20)
  await touch.up()
  await settled(page)
})

test('a flick into either end bounces, and a jump by the app does not', async ({ page }) => {
  await open(page, '/money/home')
  await long(page)
  await page.evaluate(() => window.scrollTo(0, 900))
  await page.waitForTimeout(300)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(300)
  expect(await seen(page)).toMatchObject({ low: 0, high: 0 })

  // The finger leaves while the page is still short of its end, which only its momentum reaches.
  const touch = await finger(page)
  const flick = async (distance: number) => {
    await touch.down(200, distance < 0 ? 600 : 300)
    await touch.drag(0, distance)
    expect(await offset(page)).toBe(0)
    await touch.up()
    // This browser gives a simulated finger no momentum, so it is played here.
    await page.evaluate(
      (step) => {
        let frames = 30
        const glide = () => {
          window.scrollBy(0, step)
          if (--frames) requestAnimationFrame(glide)
        }
        glide()
      },
      -Math.sign(distance) * 25,
    )
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight - 1300))
  await flick(-300)
  await expect.poll(async () => (await seen(page)).low).toBeLessThan(-8)
  await settled(page)
  await page.evaluate(() => window.scrollTo(0, 450))
  await flick(300)
  await expect.poll(async () => (await seen(page)).high).toBeGreaterThan(8)
  await settled(page)
  expect((await seen(page)).message).toBe(false)
})

test('a touchpad or wheel stretches the ends too', async ({ page }) => {
  await open(page, '/money/home')
  await long(page)
  await page.mouse.move(200, 400)
  await page.mouse.wheel(0, -100)
  await expect.poll(async () => (await seen(page)).high).toBeGreaterThan(8)
  await settled(page)
  expect((await seen(page)).message).toBe(false)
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

test('signed out, the FAQ refreshes too', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.goto('/mcp')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.evaluate(() => Object.assign(window, { stillHere: true }))
  const touch = await finger(page)
  await touch.down(200, 200)
  await touch.drag(0, 220)
  await touch.up()
  await page.waitForFunction(() => !('stillHere' in window))
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})
