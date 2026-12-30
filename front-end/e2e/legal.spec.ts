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
