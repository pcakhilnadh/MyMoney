import { expect, test } from '@playwright/test'

const ADDRESS = 'https://mytracker.akhilnadhpc.in/api/mcp'

// Search engines and AI assistants often read a page without running its scripts.
test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false })

  test('the connectors page is readable and describes itself', async ({ page }) => {
    await page.goto('/connectors')
    await expect(page).toHaveTitle(/Claude, ChatGPT or Muse/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Connect your AI assistant/)
    await expect(page.getByRole('heading', { name: 'ChatGPT' })).toBeVisible()
    await expect(page.getByText(ADDRESS, { exact: true })).toBeVisible()
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute(
      'href',
      'https://mytracker.akhilnadhpc.in/connectors',
    )
    await expect(page.locator('meta[name=description]')).toHaveCount(1)
    JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)
  })

  test('crawlers find it', async ({ request }) => {
    expect(await (await request.get('/robots.txt')).text()).toContain('sitemap.xml')
    expect(await (await request.get('/sitemap.xml')).text()).toContain('/connectors</loc>')
    expect(await (await request.get('/llms.txt')).text()).toContain(ADDRESS)
    // Only this page carries its text and canonical address.
    expect(await (await request.get('/login')).text()).not.toContain('canonical')
  })
})

test('anyone can read and copy it without signing in', async ({ page, context }, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/login')
  await page.getByRole('link', { name: 'See how to connect it' }).click()
  await expect(page).toHaveURL(/\/connectors$/)
  await expect(page).toHaveTitle(/Claude, ChatGPT or Muse/)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Connect your AI assistant/)
  await expect(page.getByText('Connected assistants')).toHaveCount(0)
  await page.getByRole('button', { name: 'Copy address' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(ADDRESS)
  await expect(page.getByText('Add custom connector')).toBeHidden()
  await page.getByText('Claude', { exact: true }).click()
  await expect(page.getByText('Add custom connector')).toBeVisible()
  await page.screenshot({ path: info.outputPath('public.png'), fullPage: true })
  await page.getByRole('link', { name: 'Sign in to the app' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page).toHaveTitle('MyTracker')
})
