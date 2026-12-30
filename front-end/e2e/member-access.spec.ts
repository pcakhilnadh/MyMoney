import { expect, test } from '@playwright/test'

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
  const selector = page.getByRole('group', { name: 'App selector' })
  await expect(selector.getByRole('button', { name: 'My Money' })).toBeVisible()
  await expect(selector.getByRole('button', { name: 'My Plate' })).toHaveCount(0)
  await expect(selector.getByRole('button', { name: 'My Food' })).toHaveCount(0)

  await page.goto('/plate/today')
  await expect(page).toHaveURL(/\/money\/home$/)
})
