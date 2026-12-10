import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { chooseCategory, expandAccountGroups, fakeSignIn } from '../e2e/helpers'

// Google Play phone screenshots: fills a sample account through the real forms (offline,
// nothing reaches the API) and saves 1080x1920 PNGs to store-screens/out/.
// Run: npx playwright test -c playwright.store.config.ts
test.use({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, colorScheme: 'dark' })

const OUT = 'store-screens/out'

async function shot(page: Page, name: string) {
  await page.waitForTimeout(800) // let charts and transitions settle
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

async function addAccount(page: Page, name: string, opening: string) {
  await page.goto('/money/settings/accounts')
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill(name)
  await page.getByPlaceholder('0').first().fill(opening)
  await page.getByRole('button', { name: 'Add Account' }).click()
  await expect(page.getByRole('button', { name: 'Add payment account' })).toBeVisible()
}

async function pickDay(page: Page, day: number, monthsAgo = 0) {
  const label = await page.evaluate(
    ({ d, m }) => {
      const now = new Date()
      return new Date(now.getFullYear(), now.getMonth() - m, d).toLocaleDateString(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    },
    { d: day, m: monthsAgo },
  )
  await page.getByRole('button', { name: 'Date', exact: true }).click()
  for (let i = 0; i < monthsAgo; i++)
    await page.getByRole('button', { name: 'Previous month', exact: true }).click()
  await page.getByRole('button', { name: label, exact: true }).click()
}

async function addTransaction(
  page: Page,
  t: {
    type?: 'Expense' | 'Income'
    title: string
    amount: string
    category: string
    day: number
    monthsAgo?: number
  },
) {
  await page.goto('/money/expenses/new')
  if (t.type === 'Income') await page.getByRole('button', { name: 'Income', exact: true }).click()
  await page.getByLabel('Title').fill(t.title)
  await page.getByLabel('Amount').fill(t.amount)
  await chooseCategory(page, t.category)
  await pickDay(page, t.day, t.monthsAgo)
  const account = t.type === 'Income' ? 'Received into' : 'Paid from'
  await page.getByRole('combobox', { name: account, exact: true }).click()
  await page.getByRole('option', { name: /HDFC Savings/ }).click()
  await page.getByRole('button', { name: /^Save/ }).first().click()
  await expect(page).not.toHaveURL(/expenses\/new/)
}

test('Play Store screenshots', async ({ page }) => {
  test.setTimeout(240_000)
  await page.route('**/api/**', (route) => route.abort())
  await fakeSignIn(page, { sub: 'store-demo', email: 'demo@example.com', name: 'Asha Menon' })
  // Show what a regular member sees: My Money only.
  await page.addInitScript(() =>
    localStorage.setItem(
      'mytracker.access.store-demo',
      JSON.stringify({ role: 'member', entitlements: ['money'] }),
    ),
  )
  await page.addInitScript(() =>
    localStorage.setItem('mytracker.install-dismissed-at', String(Date.now())),
  )

  await addAccount(page, 'HDFC Savings', '85000')
  await addAccount(page, 'SBI Savings', '40000')

  const today = new Date().getDate()
  const day = (d: number) => Math.min(d, today)
  const items: Parameters<typeof addTransaction>[1][] = [
    {
      type: 'Income' as const,
      title: 'December salary',
      amount: '92000',
      category: 'Salary',
      day: day(1),
    },
    { title: 'Rent', amount: '22000', category: 'Housing', day: day(1) },
    { title: 'Groceries – BigBasket', amount: '3450', category: 'Food & Dining', day: day(2) },
    { title: 'Electricity bill', amount: '1860', category: 'Bills & Utilities', day: day(3) },
    { title: 'Metro card top-up', amount: '500', category: 'Transportation', day: day(4) },
    { title: 'Netflix', amount: '649', category: 'Subscriptions', day: day(5) },
    { title: 'Dinner with friends', amount: '2380', category: 'Food & Dining', day: day(6) },
    { title: 'Running shoes', amount: '4999', category: 'Shopping', day: day(7) },
    { title: 'Pharmacy', amount: '720', category: 'Health & Wellness', day: day(8) },
    { title: 'Movie tickets', amount: '900', category: 'Entertainment & Recreation', day: day(9) },
    { title: 'Coffee', amount: '260', category: 'Food & Dining', day: day(10) },
  ]
  // Earlier months, so the spending trend has history.
  const earlier = [41200, 36800, 44100, 39500, 35900]
  earlier.forEach((total, i) => {
    const monthsAgo = i + 1
    items.push(
      { type: 'Income', title: 'Salary', amount: '92000', category: 'Salary', day: 1, monthsAgo },
      { title: 'Rent', amount: '22000', category: 'Housing', day: 1, monthsAgo },
      {
        title: 'Groceries',
        amount: String(total - 28000),
        category: 'Food & Dining',
        day: 12,
        monthsAgo,
      },
      { title: 'Shopping', amount: '6000', category: 'Shopping', day: 18, monthsAgo },
    )
  })
  for (const item of items) await addTransaction(page, item)

  await page.goto('/money/budgets')
  await page.getByRole('button', { name: 'Set monthly budget' }).click()
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('60000')
  await page.getByRole('button', { name: 'Save monthly budget' }).click()
  await expect(page).toHaveURL(/\/money\/budgets$/)

  for (const [name, path] of [
    ['1-home', '/money/home'],
    ['2-transactions', '/money/transactions'],
    ['3-budgets', '/money/budgets'],
    ['4-insights', '/money/insights'],
    ['5-accounts', '/money/settings/accounts'],
  ] as const) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    if (name === '5-accounts') {
      await expandAccountGroups(page)
      await page.getByRole('button', { name: 'Show Bank total and balances' }).click()
    }
    await shot(page, name)
  }
})

// Play's 1024x500 feature graphic, built from the icon and the home screenshot above.
test.describe('feature graphic', () => {
  test.use({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 })

  test('Play Store feature graphic', async ({ page }) => {
    const asData = (file: string) =>
      `data:image/png;base64,${readFileSync(file).toString('base64')}`
    await page.setContent(`<!doctype html>
<html><head><style>
  * { margin: 0; box-sizing: border-box; }
  body { width: 1024px; height: 500px; overflow: hidden; font-family: 'Segoe UI', Inter, system-ui, sans-serif;
    background: radial-gradient(circle at 78% 30%, #2a2f6b 0%, #12132a 45%, #0a0a0f 100%); color: #fff; }
  .text { position: absolute; left: 64px; top: 0; bottom: 0; width: 520px; display: flex;
    flex-direction: column; justify-content: center; gap: 22px; }
  .brand { display: flex; align-items: center; gap: 16px; font-size: 34px; font-weight: 700; }
  .brand img { width: 64px; height: 64px; border-radius: 16px; }
  h1 { font-size: 46px; line-height: 1.08; font-weight: 800; letter-spacing: -0.5px; }
  h1 span { background: linear-gradient(90deg, #7c6cff, #3ddc97); -webkit-background-clip: text; color: transparent; }
  p { font-size: 21px; color: rgba(255,255,255,.72); }
  .phone { position: absolute; right: 70px; top: 46px; width: 250px; height: 520px; border-radius: 34px;
    padding: 9px; background: #1b1d2e; box-shadow: 0 30px 80px rgba(124,108,255,.35), 0 0 0 2px #2e3150;
    transform: rotate(-6deg); }
  .phone img { width: 100%; height: 100%; object-fit: cover; object-position: top; border-radius: 26px; }
</style></head><body>
  <div class="text">
    <div class="brand"><img src="${asData('public/icon-512.png')}" alt="" />MyTracker</div>
    <h1>Know where your <span>money goes.</span></h1>
    <p>Budgets, spending and accounts in one place.<br />Works offline.</p>
  </div>
  <div class="phone"><img src="${asData(`${OUT}/1-home.png`)}" alt="" /></div>
</body></html>`)
    await page.screenshot({ path: `${OUT}/feature-graphic.png` })
  })
})
