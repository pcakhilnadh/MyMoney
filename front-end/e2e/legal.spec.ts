import { expect, test } from '@playwright/test'
import { fakeSignIn } from './helpers'

// Google Play links to these from the store listing, so they must open without signing in.
test('privacy policy and account deletion pages are public', async ({ page }) => {
  await page.goto('/privacy')
  await expect(page).toHaveURL(/\/privacy$/)
  await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'What we collect' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'AI assistants you connect' })).toBeVisible()

  await page.getByRole('link', { name: 'Delete your account' }).click()
  await expect(page).toHaveURL(/\/delete-account$/)
  await expect(page.getByRole('heading', { name: 'Delete your account' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'How to ask' })).toBeVisible()
  await expect(page.locator('a[href^="mailto:"]').first()).toHaveAttribute(
    'href',
    /subject=Delete%20my%20MyTracker%20account/,
  )
})

test('login shows the app icon and its three areas', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('/login')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Manage your money, food and habits.',
  )
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Money',
    /Food.*Early access/,
    /Habits.*Coming soon/,
  ])
  const icon = page.locator('img[src="/icon.svg"]')
  expect(await icon.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  const wide = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(wide).toBeLessThanOrEqual(360)
})

test('login links to the privacy policy', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('link', { name: 'privacy policy' }).click()
  await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible()
})

test('profile links to privacy and account deletion', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page)
  await page.goto('/personal')
  await page.getByRole('link', { name: /Delete my account/ }).click()
  await expect(page).toHaveURL(/\/delete-account$/)
  await expect(page.getByRole('heading', { name: 'Delete your account' })).toBeVisible()
})

const PAGES = ['/mcp', '/privacy', '/delete-account']

test('signed out, the FAQ pages have a top bar with only the name', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/auth/refresh', (route) => route.abort())
  for (const path of PAGES) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const bar = page.getByRole('banner').first()
    await expect(bar).toHaveCSS('height', '68px')
    await expect(bar.getByRole('link')).toHaveText(['MyTracker'])
    await expect(bar.getByRole('button')).toHaveCount(0)
    await expect(page.locator('.bottom-nav')).toHaveCount(0)
    await expect(page.getByRole('link', { name: /^Back to/ })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Back to your profile' })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath(`out${path.replace('/', '-')}.png`) })
  }
  await page.getByRole('link', { name: 'MyTracker', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
})

test('signed in, the FAQ pages keep both bars of the app used last', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      json: { role: 'owner', plan: 'free', entitlements: ['money', 'food', 'plate'] },
    }),
  )
  await fakeSignIn(page)
  for (const [home, name] of [
    ['/money/home', 'My Money'],
    ['/food/home', 'My Food'],
    ['/plate/today', 'My Plate'],
  ]) {
    await page.goto(home)
    await expect(page.locator('.bottom-nav')).toBeVisible()
    for (const path of PAGES) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByRole('button', { name: `${name}, switch app` })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Your profile' })).toBeVisible()
      await expect(page.getByRole('button', { name: /^Notifications/ })).toBeVisible()
      const nav = page.getByRole('navigation', { name: `${name} navigation` })
      await expect(nav).toBeVisible()
      await expect(nav.locator('[aria-current]')).toHaveCount(0)
    }
    await page.screenshot({ path: info.outputPath(`in-${name.replace(' ', '-')}.png`) })
  }
  // The + of My Plate works here too, and the tabs lead back into the app.
  const create = page.getByRole('button', { name: 'Create' })
  await create.click()
  await expect(create).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('navigation').getByRole('link', { name: 'Cart' }).click()
  await expect(page).toHaveURL(/\/plate\/cart$/)
})
