import { expect, test, type Locator, type Page } from '@playwright/test'
import { fakeSignIn, openPersonal, switchApp } from './helpers'
import pkg from '../package.json' with { type: 'json' }

async function openProfile(page: Page, server: object | null) {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/api/version', (route) =>
    server ? route.fulfill({ json: server }) : route.abort(),
  )
  await fakeSignIn(page)
  await page.goto('/personal')
}

test('the profile shows this build next to the deployed one', async ({ page }) => {
  await openProfile(page, { version: pkg.version, api: 'v1', apis: ['v1'], commit: null })
  await expect(page.getByTestId('app-version')).toHaveText(new RegExp(`^v${pkg.version}`))
  await expect(page.getByTestId('server-version')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Reload to update' })).toHaveCount(0)
})

test('a newer deploy offers a reload', async ({ page }) => {
  await openProfile(page, { version: '99.0.0', api: 'v1', apis: ['v1'], commit: null })
  await expect(page.getByTestId('server-version')).toHaveText('Server v99.0.0')
  await expect(page.getByRole('button', { name: 'Reload to update' })).toBeVisible()
})

test('a new deploy without a new version number offers a reload too', async ({ page }) => {
  await openProfile(page, { version: pkg.version, api: 'v1', apis: ['v1'], commit: 'abc1234' })
  await expect(page.getByRole('button', { name: 'Reload to update' })).toBeVisible()
  await expect(page.getByTestId('server-version')).toHaveCount(0)
  await expect(page.getByRole('status', { name: 'New version' })).toContainText(
    'Refresh to get the latest changes.',
  )
})

test('an unreachable server is said plainly', async ({ page }) => {
  await openProfile(page, null)
  await expect(page.getByTestId('app-version')).toHaveText(new RegExp(`^v${pkg.version}`))
  await expect(page.getByRole('button', { name: 'Reload to update' })).toHaveCount(0)
})

test('a new version is announced on every screen for as long as the profile offers it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let version = pkg.version
  await openProfile(page, null)
  await page.route('**/api/version', (route) =>
    route.fulfill({ json: { version, api: 'v1', apis: ['v1'], commit: null } }),
  )
  const message = page.getByRole('status', { name: 'New version' })
  const link = page.getByRole('button', { name: 'Reload to update' })
  const checked = page.waitForResponse('**/api/version')
  await page.goto('/money/home')
  await checked
  await expect(message).toHaveCount(0)

  // Released while the app is open: the profile finds it, and both show it together.
  version = '99.0.0'
  await openPersonal(page)
  await expect(link).toBeVisible()
  await expect(message).toContainText('Refresh to get version 99.0.0.')
  await page.screenshot({ path: test.info().outputPath('update-profile.png') })
  // It never covers the end of a screen, or anything fixed to the bottom.
  await page.getByRole('link', { name: 'Akhilnadh PC' }).scrollIntoViewIfNeeded()
  // Once open, it reaches down to the handle at the very bottom.
  await expect
    .poll(async () => {
      const { y, height } = (await page.getByRole('group', { name: 'Personal' }).boundingBox())!
      return y + height
    })
    .toBe(844 - 26)
  const clear = async (above: Locator, below: Locator) => {
    const [a, b] = [(await above.boundingBox())!, (await below.boundingBox())!]
    expect(a.y + a.height).toBeLessThanOrEqual(b.y)
  }
  await clear(page.getByRole('link', { name: 'Akhilnadh PC' }), message)
  await clear(message, page.getByRole('button', { name: 'Sign out' }))
  await page.screenshot({ path: test.info().outputPath('update-profile-end.png') })

  await page.getByRole('link', { name: /Testimony & feedback/ }).click()
  await expect(page).toHaveURL(/\/personal\/feedback$/)
  await expect(message).toBeVisible()
  // The message moves once the form is there.
  await expect(page.locator('form.personal-fixed-action')).toBeVisible()
  await clear(message, page.locator('form.personal-fixed-action'))
  await clear(message, page.getByRole('main').getByRole('heading').first())
  await page.screenshot({ path: test.info().outputPath('update-profile-feedback.png') })
  await page.goBack()

  // There is no dismissing it, and it follows to every screen.
  await expect(message.getByRole('button')).toHaveText(['Refresh'])
  await switchApp(page, 'My Money')
  await expect(message).toBeVisible()
  await page.goto('/money/budgets')
  await expect(message).toBeVisible()

  // Refresh reloads the app; the message goes once the new version is the one running.
  version = pkg.version
  const reloaded = page.waitForEvent('load')
  const last = page.waitForResponse('**/api/version')
  await message.getByRole('button', { name: 'Refresh' }).click()
  await reloaded
  await last
  await expect(page.getByRole('heading', { name: 'Budgets' })).toBeVisible()
  await expect(message).toHaveCount(0)
})

test('the update and install messages stay, piled behind their number', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route('**/api/version', (route) =>
    route.fulfill({ json: { version: '99.0.0', api: 'v1', apis: ['v1'], commit: null } }),
  )
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page)
  const update = page.getByRole('status', { name: 'New version' })
  const pile = page.getByRole('button', { name: 'View 2 messages' })
  await page.goto('/money/budgets')
  await expect(update).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('beforeinstallprompt')))
  await expect(pile).toBeVisible()
  // They are the app's own, so the bell doesn't count them.
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible()
  await page.waitForTimeout(6000)
  await expect(pile).toBeVisible()

  await pile.click()
  const install = page.getByRole('status', { name: 'Install MyTracker' })
  const [first, second] = [
    update.getByRole('button', { name: 'Refresh' }),
    install.getByRole('button', { name: 'Install MyTracker as an app' }),
  ]
  await expect(second).toBeVisible()
  await page.waitForTimeout(700)
  const [a, b] = [(await first.boundingBox())!, (await second.boundingBox())!]
  expect([a.x, a.width, a.height]).toEqual([b.x, b.width, b.height])
  await page.screenshot({ path: test.info().outputPath('pile-open.png') })
  await page.getByRole('heading', { name: 'Budgets' }).click()
  await expect(pile).toBeVisible()
})
