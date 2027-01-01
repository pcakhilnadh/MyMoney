import { expect, test } from '@playwright/test'
import { fakeSignIn } from './helpers'

test('food home, goal, diary and insights use logged data', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const today = new Date()
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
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
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'owner', entitlements: ['money', 'food', 'plate'] } }),
  )
  await page.route('**/sync/{money,food}/push', (route) =>
    route.fulfill({ json: { accepted: [], conflicts: [] } }),
  )
  const entry = {
    id: 'egg',
    entry_date: key,
    meal: 'breakfast',
    food_id: 'egg',
    food_name: 'Egg',
    weight_g: 50,
    calories: 75,
    carbs: 1,
    protein: 6,
    fat: 5,
    image: null,
    version: 1,
    status: 'active',
    created_at: `${key}T08:00:00.000Z`,
    updated_at: `${key}T08:00:00.000Z`,
  }
  await page.route('**/sync/{money,food}/pull', (route) =>
    route.fulfill({
      json: {
        categories: [],
        accounts: [],
        merchants: [],
        transactions: [],
        budgets: [],
        due_payments: [],
        meal_logs: [entry],
        groups: [],
        invitations: [],
        server_time: new Date().toISOString(),
      },
    }),
  )
  let goal: number | null = null
  await page.route('**/food/goal', (route) => {
    if (route.request().method() === 'PUT') goal = route.request().postDataJSON().calories
    return route.fulfill({ json: { calories: goal } })
  })
  await fakeSignIn(page)
  await page.goto('/food/home')
  await expect(page.getByRole('region', { name: 'Calories today' })).toContainText('75 kcal')
  const breakfast = page.getByRole('link', { name: /breakfast.*75 kcal/i })
  const dinner = page.getByRole('link', { name: /dinner.*add/i })
  const streak = page.getByRole('link', { name: /day streak/i })
  const navigation = page.getByRole('navigation', { name: 'My Food navigation' })
  await expect(breakfast).toHaveCSS('display', 'flex')
  await expect(streak).toHaveCSS('display', 'flex')
  await expect(navigation).toHaveCSS('background-color', 'rgb(21, 21, 28)')
  const dinnerBox = await dinner.boundingBox()
  const navigationBox = await navigation.boundingBox()
  expect(dinnerBox).not.toBeNull()
  expect(navigationBox).not.toBeNull()
  expect(dinnerBox!.y + dinnerBox!.height).toBeLessThanOrEqual(navigationBox!.y)
  await page.getByRole('button', { name: 'Set daily goal' }).click()
  await page.getByLabel('Daily calorie goal').fill('2000')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('of 2,000 kcal', { exact: false })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 640 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  const narrowDinner = await dinner.boundingBox()
  const narrowNavigation = await navigation.boundingBox()
  expect(narrowDinner!.y + narrowDinner!.height).toBeLessThanOrEqual(narrowNavigation!.y)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('link', { name: 'Diary', exact: true }).click()
  await expect(page.getByText('Egg · 50 g')).toBeVisible()
  await page.getByRole('button', { name: 'Previous month' }).click()
  await page.getByRole('button', { name: 'Jump to today' }).click()
  await expect(page.getByText('Egg · 50 g')).toBeVisible()
  await page.getByRole('link', { name: 'Insights', exact: true }).click()
  await expect(page.getByText('Goal 2,000 kcal', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  await expect(page.getByText(/^This month ·/)).toBeVisible()
})

test('a meal an AI assistant logged is announced, tagged and then seen', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  // Midday: in the evening the streak reminder would wait in the bell as well.
  await page.addInitScript(() => {
    Date.prototype.getHours = () => 12
  })
  const now = new Date()
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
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
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'member', entitlements: ['money', 'food', 'plate'] } }),
  )
  await page.route('**/food/goal', (route) => route.fulfill({ json: { calories: 2000 } }))
  const food = (
    id: string,
    calories: number,
    weight_g: number | null,
    added_by: string | null,
  ) => ({
    id,
    entry_date: key,
    meal: added_by ? 'lunch' : 'breakfast',
    food_id: 'assistant',
    food_name: id,
    weight_g,
    calories,
    carbs: null,
    protein: null,
    fat: null,
    image: null,
    added_by,
    version: 1,
    status: 'active',
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  })
  await page.route('**/sync/food/pull*', (route) =>
    route.fulfill({
      json: {
        meal_logs: [
          food('Rice', 260, 200, 'Claude'),
          food('Fish curry', 310, null, 'Claude'),
          food('Egg', 75, 50, null),
        ],
        server_time: now.toISOString(),
      },
    }),
  )
  await fakeSignIn(page)
  // Told in any app, not only in My Food.
  await page.goto('/money/home')
  await page.getByRole('button', { name: 'Notifications, 1 waiting' }).click()
  const told = page.getByRole('link', { name: /Lunch added by Claude/ })
  await expect(told).toContainText('570 kcal')
  await page.waitForTimeout(400)
  await page.screenshot({ path: info.outputPath('bell.png') })
  await told.click()

  await expect(page).toHaveURL(new RegExp(`/food/diary\\?date=${key}$`))
  await expect(page.getByText('Added by AI · Claude')).toHaveCount(2)
  await expect(page.getByText('Rice · 200 g')).toBeVisible()
  // No weight was given, so none is shown.
  await expect(page.getByText(/^Fish curry/)).toHaveText('Fish curryAdded by AI · Claude')
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible()
  await page.getByText(/^Fish curry/).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('diary.png'), fullPage: true })
  await page.reload()
  await expect(page.getByText('Added by AI · Claude')).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible()

  // A food that is wrong can be taken out; it stays when the question is answered with no.
  const pushed: { food_name: string; status: string; version: number }[] = []
  await page.route('**/sync/food/push', (route) => {
    const { meal_logs } = route.request().postDataJSON()
    pushed.push(...meal_logs)
    return route.fulfill({
      json: {
        accepted: meal_logs.map(({ id }: { id: string }) => ({ entity: 'meal_logs', id })),
        conflicts: [],
      },
    })
  })
  // From here on the server only reports changes, and there are none.
  await page.route('**/sync/food/pull*', (route) =>
    route.fulfill({ json: { meal_logs: [], server_time: now.toISOString() } }),
  )
  await page.screenshot({ path: info.outputPath('delete.png') })
  const dialog = page.getByRole('alertdialog')
  await page.getByRole('button', { name: 'Delete Fish curry' }).click()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByText(/^Fish curry/)).toBeVisible()
  await page.getByRole('button', { name: 'Delete Fish curry' }).click()
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText(/^Fish curry/)).toHaveCount(0)
  await expect(page.getByText('1 item · 260 kcal')).toBeVisible()
  await expect
    .poll(() => pushed.map(({ food_name, status, version }) => [food_name, status, version]))
    .toEqual([['Fish curry', 'deleted', 2]])
})
