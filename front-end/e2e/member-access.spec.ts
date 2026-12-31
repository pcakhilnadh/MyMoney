import { expect, test } from '@playwright/test'
import { openPersonal } from './helpers'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')

// Members see only My Money; My Plate and My Food are for admins and owners.
test('a member sees only My Money and is sent back from My Plate', async ({ page }) => {
  const who = { sub: 'member-1', email: 'member@gmail.com', name: 'Member One' }
  const token = `h.${b64({ ...who, exp: Math.floor(Date.now() / 1000) + 3600 })}.s`
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'member', plan: 'free', entitlements: ['money'] } }),
  )
  await page.addInitScript((t) => localStorage.setItem('exptracker.idtoken', t), token)

  await page.goto('/money/home')
  // Nothing to switch to: the app's name only leads home, also from the profile.
  const top = page.getByRole('banner')
  await expect(page.getByRole('button', { name: /switch app$/ })).toHaveCount(0)
  await expect(top.getByRole('link', { name: 'My Money' })).toBeVisible()
  await openPersonal(page)
  await expect(page).toHaveURL(/\/personal$/)
  await top.getByRole('link', { name: 'My Money' }).click()
  await expect(page).toHaveURL(/\/money\/home$/)

  await page.goto('/plate/today')
  await expect(page).toHaveURL(/\/money\/home$/)
})
