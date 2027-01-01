import { expect, test } from '@playwright/test'
import { fakeSignIn, openPersonal, switchApp } from './helpers'

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await page.route('**/auth/me', (route) =>
    route.fulfill({
      json: { role: 'owner', plan: 'free', entitlements: ['money', 'food', 'plate'] },
    }),
  )
  await fakeSignIn(page)
})

test('the bar opens to switch apps, in the colour of each', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  await page.goto('/money/home')
  const switcher = page.getByRole('button', { name: /switch app$/ })
  const tiles = page.getByRole('group', { name: 'App selector' })
  const surface = page.locator('.top-bar-surface')
  const bell = page.getByRole('button', { name: 'Notifications' })
  await expect(tiles).toHaveCount(0) // out of reach while closed
  await expect(surface).toHaveCSS('height', '68px')

  await switcher.click()
  await expect(switcher).toHaveAttribute('aria-expanded', 'true')
  await expect(tiles.getByRole('button')).toHaveCount(3)
  await expect(tiles.getByRole('button', { name: 'My Money' })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await page.waitForTimeout(500)
  await page.screenshot({ path: test.info().outputPath('open.png') })

  // Escape, a tap outside and the bell close it.
  await tiles.getByRole('button', { name: 'My Food' }).focus()
  await page.keyboard.press('Escape')
  await expect(switcher).toHaveAttribute('aria-expanded', 'false')
  await expect(switcher).toBeFocused()
  await switcher.click()
  await page.mouse.click(200, 600)
  await expect(switcher).toHaveAttribute('aria-expanded', 'false')
  await expect(page).toHaveURL(/\/money\/home$/)
  await switcher.click()
  await bell.click()
  await expect(switcher).toHaveAttribute('aria-expanded', 'false')
  await expect(bell).toHaveAttribute('aria-expanded', 'true')
  // Only the one whose panel is open looks picked.
  const picked = 'rgb(143, 182, 255)'
  await expect(bell).toHaveCSS('background-color', picked)
  await expect(switcher).not.toHaveCSS('background-color', picked)
  await switcher.click()
  await expect(switcher).toHaveCSS('background-color', picked)
  await expect(bell).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await bell.click()
  await page.keyboard.press('Escape')
  await expect(bell).toHaveAttribute('aria-expanded', 'false')

  for (const [name, path, background, color] of [
    ['My Food', '/food/home', 'rgb(13, 33, 27)', 'rgb(127, 230, 182)'],
    ['My Plate', '/plate/today', 'rgb(39, 15, 21)', 'rgb(255, 143, 154)'],
    ['My Money', '/money/home', 'rgb(16, 26, 48)', 'rgb(143, 182, 255)'],
  ] as const) {
    await switchApp(page, name)
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(switcher).toHaveText(name)
    await expect(surface).toHaveCSS('background-color', background)
    await expect(bell).toHaveCSS('color', color)
    await page.waitForTimeout(500)
    await page.screenshot({ path: test.info().outputPath(`${path.split('/')[1]}.png`) })
  }
})

test('the name leads home, from the screens of the profile to the app used last', async ({
  page,
}) => {
  const name = page.getByRole('banner').getByRole('link', { name: 'MyTracker' })
  await page.goto('/money/budgets')
  await name.click()
  await expect(page).toHaveURL(/\/money\/home$/)
  for (const [path, home] of [
    ['/plate/cart', '/plate/today'],
    ['/food/diary', '/food/home'],
  ]) {
    await page.goto(path)
    await expect(page.locator('.bottom-nav')).toBeVisible()
    const panel = await openPersonal(page)
    await panel.getByRole('link', { name: 'Testimony & feedback' }).click()
    await expect(page).toHaveURL(/\/personal\/feedback$/)
    await name.click()
    await expect(page).toHaveURL(new RegExp(`${home}$`))
  }
})

test('the picture opens the profile in the bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/money/home')
  const picture = page.getByRole('button', { name: 'Your profile' })
  const bell = page.getByRole('button', { name: 'Notifications', exact: true })
  const panel = page.getByRole('group', { name: 'Personal' })
  await expect(panel).toHaveCount(0)
  await picture.click()
  await expect(picture).toHaveCSS('background-color', 'rgb(143, 182, 255)')
  await expect(panel.getByRole('heading', { name: 'Test' })).toBeVisible()
  await expect(panel).toContainText('Free plan · Owner')
  await expect(panel.getByRole('button', { name: 'Sync now' })).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({ path: test.info().outputPath('personal.png') })

  // It reaches the bottom of the screen, where Sign out stays while the rest scrolls.
  const signOut = panel.getByRole('button', { name: 'Sign out' })
  const bottom = async () => {
    const { y, height } = (await panel.boundingBox())!
    return y + height
  }
  // Below it is only the handle that closes it.
  const handle = page.getByRole('button', { name: 'Close panel' })
  expect(await bottom()).toBe(844 - 26)
  expect((await handle.boundingBox())!.y).toBe(844 - 26)
  const before = await signOut.boundingBox()
  await panel.getByRole('link', { name: 'Akhilnadh PC' }).scrollIntoViewIfNeeded()
  expect(await signOut.boundingBox()).toEqual(before)
  await expect(signOut).toBeInViewport()
  await page.screenshot({ path: test.info().outputPath('personal-end.png') })

  // One panel at a time.
  await bell.click()
  await expect(panel).toHaveCount(0)
  await expect(picture).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await picture.click()
  await panel.getByRole('link', { name: 'Testimony & feedback' }).click()
  await expect(page).toHaveURL(/\/personal\/feedback$/)
  await expect(panel).toHaveCount(0)
  // Back returns to the profile it was opened from, and only that once.
  await page.goBack()
  await expect(page).toHaveURL(/\/money\/home$/)
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.bottom-nav')).toBeVisible()
  await expect(panel).toHaveCount(0)
  await picture.click()
  // A tap or a short press isn't enough, and neither is sliding off it.
  await signOut.click()
  await signOut.click({ delay: 500 })
  await expect(signOut).toHaveText('Press and hold')
  await expect(signOut).toHaveText('Sign out')
  const { x, y } = (await signOut.boundingBox())!
  await page.mouse.move(x + 100, y + 20)
  await page.mouse.down()
  await expect(signOut).toHaveText('Hold to sign out')
  await page.mouse.move(x + 130, y + 20)
  await expect(signOut).toHaveText('Press and hold')
  await page.waitForTimeout(1100)
  await page.mouse.up()
  await signOut.press('Enter')
  await expect(page).toHaveURL(/\/money\/home$/)
  // Held until it is full, here by keyboard.
  await signOut.press('Enter', { delay: 1200 })
  await expect(page).toHaveURL(/\/login/)
})

test('a panel is pushed up and away by its edge, or closed by its handle', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page)
  await page.goto('/money/home')
  const picture = page.getByRole('button', { name: 'Your profile' })
  const surface = page.locator('.top-bar-surface')
  const edge = async () => (await surface.boundingBox())!.height
  const client = await context.newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: y === undefined ? [] : [{ x: 200, y }],
    })
  /** Pushes slowly and holds still before letting go, so that only the distance counts. */
  const push = async (from: number, to: number) => {
    await touch('touchStart', from)
    for (let y = from; y > to; y -= 20) await touch('touchMove', y)
    await touch('touchMove', to)
    await page.waitForTimeout(150)
  }

  // A little way: it follows, and opens again.
  await picture.click()
  await expect.poll(edge).toBe(844)
  await push(830, 700)
  expect(await edge()).toBeGreaterThan(690)
  expect(await edge()).toBeLessThan(760)
  await touch('touchEnd')
  await expect.poll(edge).toBe(844)
  await expect(picture).toHaveAttribute('aria-expanded', 'true')

  // Further: it closes.
  await push(830, 420)
  await touch('touchEnd')
  await expect(picture).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(edge).toBe(68)

  // A flick is enough, but not while the list has more to scroll to.
  await picture.click()
  await expect.poll(edge).toBe(844)
  const list = page.locator('#top-bar-personal .panel-scroll')
  await push(600, 300)
  await touch('touchEnd')
  await expect(picture).toHaveAttribute('aria-expanded', 'true')
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await push(600, 300)
  await touch('touchEnd')
  await expect(picture).toHaveAttribute('aria-expanded', 'false')
  await context.close()
})

test('a mouse or the keyboard closes a panel by its handle', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 })
  await page.goto('/money/home')
  const picture = page.getByRole('button', { name: 'Your profile' })
  const handle = page.getByRole('button', { name: 'Close panel' })
  await expect(handle).toHaveCount(0)
  await picture.click()
  await expect(handle).toBeVisible()
  await handle.click()
  await expect(picture).toHaveAttribute('aria-expanded', 'false')
  await expect(picture).toBeFocused()

  await picture.press('Enter')
  await handle.press('Enter')
  await expect(picture).toHaveAttribute('aria-expanded', 'false')

  // Pushed a little and let go isn't a click; pushed far, it closes.
  const drag = async (by: number) => {
    await picture.click()
    await expect(page.locator('.top-bar-surface')).toHaveCSS('height', '800px')
    await page.mouse.move(500, 788)
    await page.mouse.down()
    await page.mouse.move(500, 788 - by, { steps: 8 })
    await page.waitForTimeout(150)
    await page.mouse.up()
  }
  await drag(80)
  await expect(picture).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(page.locator('.top-bar-surface')).toHaveCSS('height', '68px')
  await drag(500)
  await expect(picture).toHaveAttribute('aria-expanded', 'false')
})

test('Sync now says so at once, before the server answers', async ({ page }) => {
  await page.goto('/money/home')
  const panel = await openPersonal(page)
  const sync = panel.getByRole('region', { name: 'Sync status' })
  await expect(sync).toContainText('Sync needs attention')
  let answer = () => {}
  const held = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/auth/refresh', async (route) => {
    await held
    await route.abort()
  })
  await sync.getByRole('button', { name: 'Sync now' }).click()
  const busy = sync.getByRole('button', { name: 'Syncing…' })
  await expect(busy).toBeDisabled({ timeout: 300 })
  await expect(sync).toContainText('Syncing your data')
  answer()
  await expect(sync.getByRole('button', { name: 'Sync now' })).toBeEnabled()
})

test('the bell says when nothing waits', async ({ page }) => {
  await page.goto('/money/budgets')
  const bell = page.getByRole('button', { name: 'Notifications', exact: true })
  const panel = page.getByRole('group', { name: 'Notifications' })
  await expect(bell).toHaveText('')
  await expect(panel).toHaveCount(0)
  await bell.click()
  await expect(panel).toContainText('You’re all caught up')
  await bell.click()
  await expect(panel).toHaveCount(0)
})

test('the bell collects what every app has to tell', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  // Evening, when a streak is about to end and tomorrow's prep is due.
  await page.addInitScript(() => {
    Date.prototype.getHours = () => 20
  })
  await page.goto('/money/home')
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible()
  await page.goto('/plate/today')
  await page.goto('/food/home')
  await expect(page.getByRole('region', { name: 'Calories today' })).toBeVisible()
  // Each app makes its own database, a moment after the first screen.
  await page.waitForFunction(async () => {
    const names = (await indexedDB.databases()).map((item) => item.name)
    return ['exptracker-1', 'myfood-1', 'myplate-1'].every((name) => names.includes(name))
  })
  await page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((item) => item.name!)
    const put = (prefix: string, rows: Record<string, object[]>) =>
      new Promise<void>((resolve, reject) => {
        const name = names.find((item) => item.startsWith(prefix) && item.endsWith('-1'))!
        const opening = indexedDB.open(name)
        opening.onerror = () => reject(opening.error)
        opening.onsuccess = () => {
          const change = opening.result.transaction(Object.keys(rows), 'readwrite')
          for (const [store, items] of Object.entries(rows))
            for (const item of items) change.objectStore(store).put(item)
          change.onerror = () => reject(change.error)
          change.oncomplete = () => {
            opening.result.close()
            resolve()
          }
        }
      })
    const day = (offset: number) => {
      const date = new Date()
      date.setDate(date.getDate() + offset)
      const two = (value: number) => String(value).padStart(2, '0')
      return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
    }
    const row = {
      version: 1,
      status: 'active',
      sync_state: 'synced',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    await put('exptracker', {
      accounts: [
        {
          ...row,
          id: 'card',
          name: 'HDFC Card',
          account_type: 'credit_card',
          currency: 'INR',
          opening_balance: 1_250_000,
          credit_limit: 10_000_000,
          payment_due_day: Number(day(3).slice(8)),
          is_default: false,
        },
      ],
      groups: [{ id: 'goa', name: 'Goa Trip', membership_status: 'invited' }],
    })
    await put('myfood', {
      meal_logs: [-1, -2].map((offset) => ({
        ...row,
        id: `log${offset}`,
        entry_date: day(offset),
        meal: 'lunch',
        food_id: 'rice',
        food_name: 'Rice',
        weight_g: 100,
        calories: 130,
        protein: 2,
        carbs: 28,
        fat: 0,
      })),
    })
    await put('myplate', {
      meta: [
        { key: 'cursor', value: '2026-01-01T00:00:00Z' },
        { key: 'me', value: { id: 'u1', name: 'Test' } },
        {
          key: 'settings',
          value: { default_group_id: null, reminder_enabled: true, reminder_time: '20:00' },
        },
      ],
      people: [{ id: 'u2', name: 'Asha' }],
      invites: [
        {
          id: 'i1',
          group_id: 'k2',
          kitchen_name: 'Family',
          kitchen_emoji: '🏡',
          invited_by: 'u2',
        },
      ],
      meals: [
        {
          id: 'm1',
          group_id: 'k1',
          meal_date: day(1),
          meal_slot: 'L',
          title: 'Rajma',
          sides: [],
          leftover_of: null,
          chef_type: 'MEMBER',
          chef_user_id: 'u1',
          attendees: ['u1'],
          guest_count: 0,
          reactions: {},
          recipe_url: null,
          prep_tasks: [
            { id: 'p1', title: 'Soak', sort_order: 0, done_by: null, done_at: null },
            { id: 'p2', title: 'Chop', sort_order: 1, done_by: 'u1', done_at: '2026-01-01' },
          ],
        },
      ],
    })
  })

  await page.goto('/money/budgets')
  const bell = page.getByRole('button', { name: 'Notifications, 5 waiting' })
  const panel = page.getByRole('group', { name: 'Notifications' })
  await expect(bell).toHaveText('5')
  await bell.click()
  const from = (name: string) => panel.getByRole('region', { name }).getByRole('link')
  await expect(from('My Money')).toHaveText([
    /HDFC Card payment due₹12,500(\.00)? · in 3 days/,
    /Join Goa Trip\?You’re invited to this group/,
  ])
  await expect(from('My Food')).toHaveText([/Keep your 2 day streakNo meal logged today yet/])
  await expect(from('My Plate')).toHaveText([
    /Join 🏡 Family\?Asha invited you to this kitchen/,
    /Prep for tomorrow1 thing still to do/,
  ])
  await page.waitForTimeout(500)
  await page.screenshot({ path: test.info().outputPath('panel.png') })

  // Each leads to where it is dealt with.
  await from('My Food').click()
  await expect(page).toHaveURL(/\/food\/add$/)
  await expect(panel).toHaveCount(0)
  // The streak was only a nudge, so a tap clears it, also after a restart. The rest stay.
  const fewer = page.getByRole('button', { name: 'Notifications, 4 waiting' })
  await expect(fewer).toHaveText('4')
  await page.reload()
  await expect(fewer).toHaveText('4')
  await fewer.click()
  await expect(from('My Food')).toHaveCount(0)
  await from('My Money').first().click()
  await expect(page).toHaveURL(/\/money\/home#payments$/)
  await expect(page.getByRole('button', { name: 'Mark paid' })).toBeInViewport()
  await expect(fewer).toHaveText('4')

  // The next evening it is back.
  await page.addInitScript(() => {
    const next = Date.now() + 86_400_000
    const RealDate = Date
    window.Date = class extends RealDate {
      constructor(...args: []) {
        super(...((args.length ? args : [next]) as []))
      }
      static now = () => next
    } as DateConstructor
  })
  // A meal today, so the streak is still alive then.
  await page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((item) => item.name!)
    const name = names.find((item) => item.startsWith('myfood') && item.endsWith('-1'))!
    await new Promise<void>((resolve, reject) => {
      const opening = indexedDB.open(name)
      opening.onsuccess = () => {
        const change = opening.result.transaction('meal_logs', 'readwrite')
        const logs = change.objectStore('meal_logs')
        const last = logs.get('log-1')
        last.onsuccess = () => {
          const now = new Date()
          const two = (value: number) => String(value).padStart(2, '0')
          const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
          logs.put({ ...last.result, id: 'log0', entry_date: today })
        }
        change.onerror = () => reject(change.error)
        change.oncomplete = () => {
          opening.result.close()
          resolve()
        }
      }
    })
  })
  await page.reload()
  await page.getByRole('button', { name: /^Notifications, / }).click()
  await expect(from('My Food')).toHaveText([/Keep your 3 day streak/])
})

test('the top bar stays at the top while the page scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 })
  const bar = page.locator('.top-bar-surface')
  const at = async () => {
    const { y, height } = (await bar.boundingBox())!
    return [y, height]
  }
  for (const path of ['/money/home', '/plate/today', '/personal/feedback', '/privacy']) {
    await page.goto(path)
    await expect(page.getByRole('button', { name: 'Your profile' })).toBeVisible()
    // The page starts right below the bar.
    expect((await page.locator('main').boundingBox())!.y, path).toBe(68)
    await page.evaluate(() => window.scrollTo(0, 400))
    expect(await at(), path).toEqual([0, 68])
  }
  expect(await page.evaluate(() => window.scrollY)).toBe(400)
  await page.screenshot({ path: test.info().outputPath('scrolled.png') })
  // Its panels open from there, and the page keeps its place.
  await openPersonal(page)
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => window.scrollY)).toBe(400)
  await page.goto('/money/home')
  await expect(page.getByRole('link', { name: 'Spending overview' })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 200))
  await page.screenshot({ path: test.info().outputPath('scrolled-money.png') })
})

test('both bars keep one height in every app', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const heights: Record<string, number[]> = {}
  for (const path of ['/money/home', '/food/home', '/food/diary', '/plate/today']) {
    await page.goto(path)
    await expect(page.locator('.bottom-nav')).toBeVisible()
    heights[path] = await page
      .locator('.top-bar-surface, .bottom-nav')
      .evaluateAll((bars) => bars.map((bar) => bar.getBoundingClientRect().height))
    // Nothing sticks out of the bottom bar.
    const fits = await page.locator('.bottom-nav').evaluate((nav) => {
      const bar = nav.getBoundingClientRect()
      return [...nav.children].every((item) => {
        const { top, bottom } = item.getBoundingClientRect()
        return top >= bar.top && bottom <= bar.bottom
      })
    })
    expect(fits, path).toBe(true)
    // The current tab is a square block that fills its fifth of the bar.
    const tab = page.locator('.bottom-nav a[aria-current="page"]')
    await expect(tab).toHaveCSS('border-radius', '0px')
    const { width, height } = (await tab.boundingBox())!
    expect([width, height], path).toEqual([78, 63]) // below the bar's 1px line
    await page.screenshot({ path: test.info().outputPath(`tab-${path.replaceAll('/', '-')}.png`) })
  }
  for (const [path, found] of Object.entries(heights)) expect(found, path).toEqual([68, 64])
})

test('everything in the bar fits narrow phones', async ({ page }) => {
  for (const width of [320, 341, 360, 375, 390]) {
    await page.setViewportSize({ width, height: 700 })
    for (const path of ['/money/home', '/plate/today', '/personal/feedback']) {
      await page.goto(path)
      await expect(page.locator('.top-bar-row')).toBeVisible()
      const edges = await page.locator('.top-bar-row > *').evaluateAll((parts) =>
        parts.map((part) => {
          const { left, right } = part.getBoundingClientRect()
          return { left, right }
        }),
      )
      const [brand, app, profile, bell] = edges
      expect(app.left, `${width} ${path}`).toBeGreaterThanOrEqual(brand.right)
      expect(profile.left, `${width} ${path}`).toBeGreaterThanOrEqual(app.right)
      expect(bell.right, `${width} ${path}`).toBeLessThanOrEqual(width)
    }
    await page.screenshot({ path: test.info().outputPath(`fits-${width}.png`) })
  }
})
