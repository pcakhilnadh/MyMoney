import { expect, test } from '@playwright/test'
import { openPersonal } from './helpers'

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')

// Members get every app, but the server can still hold one back from a role.
test('a member with only My Money sees nothing else and is sent back from My Plate', async ({
  page,
}) => {
  const who = { sub: 'member-1', email: 'member@gmail.com', name: 'Member One' }
  const token = `h.${b64({ ...who, exp: Math.floor(Date.now() / 1000) + 3600 })}.s`
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'member', plan: 'free', entitlements: ['money'] } }),
  )
  await page.addInitScript((t) => localStorage.setItem('exptracker.idtoken', t), token)

  await page.goto('/money/home')
  // Nothing to switch to: the app's name only leads home, also from the screens of the profile.
  const top = page.getByRole('banner')
  await expect(page.getByRole('button', { name: /switch app$/ })).toHaveCount(0)
  await expect(top.getByRole('link', { name: 'My Money' })).toBeVisible()
  const panel = await openPersonal(page)
  await panel.getByRole('link', { name: 'Testimony & feedback' }).click()
  await expect(page).toHaveURL(/\/personal\/feedback$/)
  await top.getByRole('link', { name: 'My Money' }).click()
  await expect(page).toHaveURL(/\/money\/home$/)

  // The owner's page sends a member to the profile.
  await page.goto('/personal/dashboard')
  await expect(panel.getByText(/^(Free plan · )?Member$/).last()).toHaveJSProperty('tagName', 'P')
  await expect(panel.getByRole('link', { name: 'Owner dashboard' })).toHaveCount(0)

  await page.goto('/plate/today')
  await expect(page).toHaveURL(/\/money\/home$/)
})
