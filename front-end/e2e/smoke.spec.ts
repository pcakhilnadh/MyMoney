import { expect, test } from '@playwright/test'
import { fakeSignIn, openPersonal, switchApp } from './helpers'

test('signed-out users are sent to login', async ({ page }) => {
  await page.goto('/money/home')
  await expect(page).toHaveURL(/\/login/)
  await expect(page).toHaveTitle('MyTracker')
  await expect(page.getByText('MyTracker')).toBeVisible()
  await expect(page.getByRole('heading', { name: /Manage your money/ })).toBeVisible()
  await expect(page.locator('h1 span').first()).toHaveCSS('color', 'rgb(118, 168, 255)')
  await expect(page.locator('img[src="/icon.svg"]')).toBeVisible()
})

test('scrolling to the bottom keeps navigation clearance on the app surface', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 })
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'owner', entitlements: ['money', 'food', 'plate'] } }),
  )
  await fakeSignIn(page)

  for (const path of ['/money/home', '/food/home', '/plate/today']) {
    await page.goto(path)
    const main = page.locator('main')
    await expect(main).toHaveClass(/app-connected-surface/)
    await expect(main).toHaveCSS('padding-bottom', '148px')
    await main.evaluate((element) => {
      const spacer = document.createElement('div')
      spacer.style.height = '1000px'
      element.appendChild(spacer)
    })
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))

    const geometry = await page.evaluate(() => {
      const main = document.querySelector('main')!
      const nav = document.querySelector('.bottom-nav')!
      const mainBounds = main.getBoundingClientRect()
      const navBounds = nav.getBoundingClientRect()
      const contentBounds = main.lastElementChild!.getBoundingClientRect()
      const aboveNav = document.elementFromPoint(window.innerWidth / 2, navBounds.top - 10)
      return {
        mainBottom: mainBounds.bottom,
        navTop: navBounds.top,
        contentBottom: contentBounds.bottom,
        aboveNavIsMain: aboveNav === main,
      }
    })
    expect(geometry.mainBottom).toBeGreaterThanOrEqual(geometry.navTop)
    expect(geometry.contentBottom).toBeLessThan(geometry.navTop)
    expect(geometry.aboveNavIsMain).toBe(true)
  }
})

test('money and food navigation share item and icon alignment', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'owner', entitlements: ['money', 'food', 'plate'] } }),
  )
  await fakeSignIn(page)

  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 700 })
    await page.goto('/money/home')
    const moneyNav = page.getByRole('navigation', { name: 'My Money navigation' })
    await expect(moneyNav.getByRole('link')).toHaveCount(5)

    const getGeometry = () =>
      page.locator('.bottom-nav a').evaluateAll((links) =>
        links.map((link) => {
          const item = link.getBoundingClientRect()
          const icon = link.querySelector('svg')!.getBoundingClientRect()
          return {
            item: { x: item.x, y: item.y, width: item.width, height: item.height },
            icon: { x: icon.x, y: icon.y, width: icon.width, height: icon.height },
          }
        }),
      )

    // My Food's home has its own larger bar, so only the columns have to line up there.
    const getColumns = async () =>
      (await getGeometry()).map(({ item, icon }) => [
        item.x + item.width / 2,
        icon.x + icon.width / 2,
      ])

    const moneyGeometry = await getGeometry()
    const moneyColumns = await getColumns()
    for (const [label, path] of [
      ['Ledger', '/money/transactions'],
      ['Add expense', '/money/expenses/new'],
      ['Budgets', '/money/budgets'],
      ['Settings', '/money/settings'],
      ['Home', '/money/home'],
    ]) {
      const link = moneyNav.getByRole('link', { name: label, exact: true })
      await link.click()
      await expect(page).toHaveURL(new RegExp(`${path}$`))
      await expect(link).toHaveAttribute('aria-current', 'page')
      expect(await getGeometry()).toEqual(moneyGeometry)
    }

    await switchApp(page, 'My Food')
    const foodNav = page.getByRole('navigation', { name: 'My Food navigation' })
    await expect(foodNav.getByRole('link')).toHaveCount(5)
    expect(await getColumns()).toEqual(moneyColumns)
    expect(moneyGeometry.every(({ item }) => item.x >= 0 && item.x + item.width <= width)).toBe(
      true,
    )

    for (const [label, path, heading] of [
      ['Diary', '/food/diary', 'Diary'],
      ['Add meal', '/food/add', 'Log Meal'],
      ['Insights', '/food/insights', 'Insights'],
      ['Profile', '/food/profile', 'Profile'],
      ['Home', '/food/home', 'Today'],
    ]) {
      const link = foodNav.getByRole('link', { name: label, exact: true })
      await link.click()
      await expect(page).toHaveURL(new RegExp(`${path}$`))
      await expect(link).toHaveAttribute('aria-current', 'page')
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
      if (path === '/food/home') expect(await getColumns()).toEqual(moneyColumns)
      else expect(await getGeometry()).toEqual(moneyGeometry)
    }
  }
})

test('signed-in shell shows tabs and settings', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'owner', entitlements: ['money', 'food', 'plate'] } }),
  )
  await fakeSignIn(page)
  await page.goto('/')
  await expect(page).toHaveURL(/\/money\/home/)
  await page.goto('/personal')
  await expect(page.getByRole('heading', { name: 'Test!' })).toBeVisible()
  await page.goto('/money')
  await expect(page).toHaveURL(/\/money\/home/)
  await expect(page.getByRole('main').getByText(/Good (morning|afternoon|evening)/)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Test!' })).toHaveCount(0)
  const switcher = page.getByRole('button', { name: /switch app$/ })
  const profile = page.getByRole('button', { name: 'Your profile' })
  await expect(page.getByRole('banner')).toContainText('MyTracker')
  await expect(switcher).toHaveText('My Money')
  await expect(page.locator('[data-app="money"]')).toHaveCSS('--primary', '#4b8bff')
  await expect(page.locator('main')).toHaveClass(/app-connected-surface/)
  await expect(page.locator('main')).toHaveCSS('background-image', 'none')
  await expect(page.locator('[data-app="money"]')).toHaveCSS('background-image', /50vh/)
  await expect(page.locator('html')).toHaveCSS('scrollbar-width', 'none')
  const spendingOverview = page.getByRole('link', { name: 'Spending overview' })
  await expect(spendingOverview).toContainText('Spent today')
  await expect(spendingOverview).toContainText('Spent this month')
  await expect(spendingOverview.locator('.rounded-2xl')).toHaveCount(0)
  await expect(spendingOverview).toHaveCSS('background-image', /color\(srgb/)
  await expect(page.getByRole('group', { name: 'Last 6 months spending by month' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('link', { name: 'Home' })).toHaveCSS('color', 'rgb(75, 139, 255)')
  await expect(page.getByRole('navigation').locator('svg').first()).toHaveCSS(
    'color',
    'rgb(75, 139, 255)',
  )
  await page.getByRole('link', { name: 'Ledger' }).click()
  await expect(page.getByRole('link', { name: 'Ledger' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('link', { name: 'Ledger' })).toHaveCSS('color', 'rgb(75, 139, 255)')
  await page.goto('/money/transactions')
  await switchApp(page, 'My Food')
  await expect(page).toHaveURL(/\/food\/home$/)
  // My Food's home uses its own lighter green.
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await expect(switcher).toHaveText('My Food')
  await expect(page.locator('main')).toHaveClass(/app-connected-surface/)
  await expect(page.locator('[data-app="food"]')).toHaveCSS('background-image', /50vh/)
  await expect(
    page.getByRole('navigation', { name: 'My Food navigation' }).locator('svg').first(),
  ).toHaveCSS('color', 'rgb(57, 201, 138)')
  await expect(
    page.getByRole('navigation', { name: 'My Food navigation' }).getByText('Home'),
  ).toHaveCSS('color', 'rgb(57, 201, 138)')
  await expect(
    page.getByRole('navigation', { name: 'My Food navigation' }).getByText('Home'),
  ).toBeVisible()
  await expect(
    page.getByRole('navigation', { name: 'My Food navigation' }).getByRole('link'),
  ).toHaveCount(5)
  await expect(page.locator('[data-app="food"]')).toHaveCSS('--primary', '#6fcf97')
  await page.reload()
  await expect(switcher).toHaveText('My Food')
  await page.goto('/food/diary')
  await expect(page).toHaveURL(/\/food\/diary$/)
  await expect(page.getByRole('heading', { name: 'Diary' })).toBeVisible()
  await switchApp(page, 'My Plate')
  await expect(page).toHaveURL(/\/plate\/today$/)
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible()
  await expect(switcher).toHaveText('My Plate')
  await expect(page.locator('main')).toHaveClass(/app-connected-surface/)
  await expect(page.locator('.min-h-screen[data-app="plate"]')).toHaveCSS(
    'background-image',
    /50vh/,
  )
  await expect(
    page.getByRole('navigation', { name: 'My Plate navigation' }).locator('svg').first(),
  ).toHaveCSS('color', 'rgb(237, 41, 57)')
  const plateNavigation = page.getByRole('navigation', { name: 'My Plate navigation' })
  await expect(plateNavigation.getByRole('link')).toHaveText(['Today', 'Plan', 'Cart', 'Kitchens'])
  await expect(plateNavigation.getByRole('button', { name: 'Create' })).toBeVisible()
  await expect(page.locator('.min-h-screen[data-app="plate"]')).toHaveCSS('--primary', '#ed2939')
  await page.goto('/plate')
  await expect(page).toHaveURL(/\/plate\/today$/)
  await switchApp(page, 'My Money')
  await expect(page).toHaveURL(/\/money\/home/)
  await page.getByRole('link', { name: 'View all', exact: true }).click()
  await expect(page).toHaveURL(/\/money\/budgets/)
  await expect(page.getByRole('heading', { name: 'Budgets' })).toBeVisible()
  await page.goto('/money/home')
  await expect(page.getByRole('link', { name: 'Ledger' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Insights' })).toHaveCount(0)
  await openPersonal(page)
  await expect(page).toHaveURL(/\/personal/)
  await expect(switcher).toHaveText('Personal')
  await expect(profile.locator('svg')).toBeVisible()
  await expect(page.locator('.bottom-nav')).toHaveCount(0)
  await expect(page.getByRole('main').getByText(/Good (morning|afternoon|evening)/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Test!' })).toBeVisible()
  await expect(page.locator('.cyber-greeting__eyebrow')).toHaveCSS('color', 'rgb(75, 139, 255)')
  await expect(page.locator('.personal-theme-money')).toHaveCSS('color', 'rgb(75, 139, 255)')
  await expect(page.locator('.personal-theme-food')).toHaveCSS('color', 'rgb(57, 201, 138)')
  await expect(page.locator('.personal-theme-plate')).toHaveCSS('color', 'rgb(237, 41, 57)')
  await expect(page.locator('.cyber-greeting__pulse')).toHaveCSS(
    'background-color',
    'rgb(237, 41, 57)',
  )
  await expect(page.getByTestId('personal-greeting-emoji')).toHaveText(/🌅|☀️|🌙/)
  await expect(page.getByText('me@gmail.com')).toHaveCount(0)
  await expect(page.getByText(/track money, food, and meals/i)).toBeVisible()
  await expect(page.getByTestId('sync-state')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Active sessions' })).toBeVisible()
  await expect(page.locator('.cyber-session-count')).toHaveCSS('color', 'rgb(142, 142, 160)')
  await expect(page.locator('.cyber-signout')).toHaveCSS('color', 'rgb(237, 41, 57)')
  await expect(page.locator('.personal-fixed-action')).toHaveCSS('position', 'fixed')
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'My Money Settings' })).toHaveCount(0)
  await switchApp(page, 'My Money')
  await expect(page).toHaveURL(/\/money\/home/)
  await expect(page.getByRole('main').getByText(/Good (morning|afternoon|evening)/)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Test!' })).toHaveCount(0)
  await expect(page.locator('.hero')).toHaveText(/Spent this month/)
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page).toHaveURL(/\/money\/settings/)
  await expect(page.getByRole('heading', { name: 'My Money Settings' })).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Payment Account' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Categories' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Budgets' })).toBeVisible()
  await page.getByRole('link', { name: 'Payment Account' }).click()
  await expect(page.getByRole('heading', { name: 'Payment Account' })).toBeVisible()
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'My Money Settings' })).toHaveCount(1)
  await openPersonal(page)
  await page.getByRole('main').getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login/)
})

test('legacy /home URL redirects to the MyMoney route', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'owner', entitlements: ['money', 'food', 'plate'] } }),
  )
  await fakeSignIn(page)
  await page.goto('/home')
  await expect(page).toHaveURL(/\/money\/home/)
  await expect(page.getByRole('link', { name: 'Spending overview' })).toContainText(
    'Spent this month',
  )

  await page.goto('/transactions?filter=recent#latest')
  await expect(page).toHaveURL(/\/money\/transactions\?filter=recent#latest$/)

  await page.goto('/settings/accounts')
  await expect(page).toHaveURL(/\/money\/settings\/accounts/)
  await expect(page.getByRole('heading', { name: 'Payment Account' })).toBeVisible()
})

test('personal top navigation uses the Google avatar when available', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/auth/me', (route) =>
    route.fulfill({ json: { role: 'owner', entitlements: ['money', 'food', 'plate'] } }),
  )
  const picture = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='
  await fakeSignIn(page, {
    sub: 'avatar-user',
    email: 'avatar@gmail.com',
    name: 'Avatar User',
    picture,
  })
  await page.goto('/money/home')

  const profile = page.getByRole('button', { name: 'Your profile' })
  await expect(profile.locator('img')).toHaveAttribute('src', picture)
  await expect(profile.locator('svg')).toHaveCount(0)
})
