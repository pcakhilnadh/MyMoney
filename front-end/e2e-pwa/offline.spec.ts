import { expect, test } from '@playwright/test'
import { fakeSignIn } from '../e2e/helpers'

test('installable and reloads offline from the service worker', async ({ page, context }) => {
  await fakeSignIn(page)
  await page.goto('/money/home')
  await page.evaluate(() => navigator.serviceWorker.ready)
  const manifest = await (await page.request.get('/manifest.webmanifest')).json()
  expect(manifest.display).toBe('standalone')

  await page.reload() // let the SW take control
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Spending overview' })).toContainText(
    'Spent this month',
    { timeout: 3000 },
  )
})

test('the service worker leaves server pages and plain files to the server', async ({ page }) => {
  await page.goto('/login')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  const fromWorker = async (path: string) => (await page.goto(path))!.fromServiceWorker()
  expect(await fromWorker('/login')).toBe(true)
  // Where people allow an AI assistant: the app's own shell would be an empty page here.
  expect(await fromWorker('/api/authorize?client_id=x')).toBe(false)
  expect(await fromWorker('/api/consent?txn_id=x')).toBe(false)
  expect(await fromWorker('/sitemap.xml')).toBe(false)
})

test('offers an install action when Chrome exposes the install prompt', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByText(/Manage your money/)).toBeVisible()

  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt')
    Object.defineProperties(event, {
      prompt: { value: async () => undefined },
      userChoice: { value: Promise.resolve({ outcome: 'accepted' }) },
    })
    window.dispatchEvent(event)
  })

  const installButton = page.getByRole('button', { name: 'Install MyTracker as an app' })
  await expect(installButton).toBeVisible()
  await installButton.click()
  await expect(installButton).toHaveCount(0)
})

test('alerts when more than ten offline changes are waiting to sync', async ({ page, context }) => {
  await fakeSignIn(page)
  await page.goto('/money/settings/accounts')
  await expect(page.getByRole('heading', { name: 'Payment Account' })).toBeVisible()
  await context.setOffline(true)

  for (let index = 1; index <= 11; index += 1) {
    await page.getByRole('button', { name: 'Add payment account' }).click()
    await page.getByPlaceholder('e.g., ICICI Bank').fill(`Offline account ${index}`)
    await page.getByRole('button', { name: 'Add Account' }).click()
  }

  // The reminder lives on the profile.
  await expect(page.getByText('11 accounts', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Your profile' }).click()
  await page.getByRole('link', { name: 'Full profile' }).click()
  const pendingAlert = page.getByRole('status')
  await expect(pendingAlert).toContainText(/changes (are )?waiting/, { timeout: 10_000 })
  await expect(pendingAlert).toContainText('Reconnect to sync your data.')
})
