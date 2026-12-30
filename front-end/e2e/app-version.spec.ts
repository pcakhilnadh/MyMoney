import { expect, test, type Page } from '@playwright/test'
import { fakeSignIn } from './helpers'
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
  await openProfile(page, { version: pkg.version, api: 'v1', apis: ['v1'], commit: 'abc1234' })
  await expect(page.getByTestId('app-version')).toHaveText(new RegExp(`^v${pkg.version}`))
  await expect(page.getByTestId('server-version')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Reload to update' })).toHaveCount(0)
})

test('a newer deploy offers a reload', async ({ page }) => {
  await openProfile(page, { version: '99.0.0', api: 'v1', apis: ['v1'], commit: null })
  await expect(page.getByTestId('server-version')).toHaveText('Server v99.0.0')
  await expect(page.getByRole('button', { name: 'Reload to update' })).toBeVisible()
})

test('an unreachable server is said plainly', async ({ page }) => {
  await openProfile(page, null)
  await expect(page.getByTestId('app-version')).toHaveText(new RegExp(`^v${pkg.version}`))
  await expect(page.getByRole('button', { name: 'Reload to update' })).toHaveCount(0)
})

test('a new version is announced on any screen until dismissed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let version = pkg.version
  await openProfile(page, null)
  await page.route('**/api/version', (route) =>
    route.fulfill({ json: { version, api: 'v1', apis: ['v1'], commit: null } }),
  )
  const message = page.getByRole('status', { name: 'New version' })
  const checked = page.waitForResponse('**/api/version')
  await page.goto('/money/home')
  await checked
  await expect(message).toHaveCount(0)

  version = '98.0.0'
  await page.goto('/money/home')
  await expect(message).toContainText('Refresh to get version 98.0.0.')
  await page.screenshot({ path: test.info().outputPath('update.png') })
  await message.getByRole('button', { name: 'Dismiss new version message' }).click()
  await expect(message).toHaveCount(0)

  // It stays away for that version, and comes back for the next one.
  const again = page.waitForResponse('**/api/version')
  await page.goto('/money/budgets')
  await again
  await expect(page.getByRole('heading', { name: 'Budgets' })).toBeVisible()
  await expect(message).toHaveCount(0)
  version = '99.0.0'
  await page.goto('/money/budgets')
  await expect(message).toContainText('99.0.0')

  // Refresh reloads the app, and doesn't nag if that version isn't out yet.
  const reloaded = page.waitForEvent('load')
  const last = page.waitForResponse('**/api/version')
  await message.getByRole('button', { name: 'Refresh' }).click()
  await reloaded
  await last
  await expect(page.getByRole('heading', { name: 'Budgets' })).toBeVisible()
  await expect(message).toHaveCount(0)
})
