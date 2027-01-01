import { expect, request, test } from '@playwright/test'
import { fakeSignIn } from '../e2e/helpers'

const API = 'http://localhost:8001/api'

test('the profile lists connected assistants and disconnects them', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const token = await fakeSignIn(page, {
    sub: 'connector-user',
    email: 'connector@gmail.com',
    name: 'Connector User',
  })
  await page.goto('/personal')
  await expect(page.getByText('No assistant is connected.')).toBeVisible()
  const titles = [
    'Everything is up to date',
    'Connected AI assistants',
    'Active sessions',
    'Testimony & feedback',
    'FAQ',
    'Connect an AI assistant',
    'Privacy policy',
    'Delete my account',
  ]
  const tops = await Promise.all(
    titles.map(async (title) => (await page.getByText(title, { exact: true }).boundingBox())!.y),
  )
  expect(tops).toEqual([...tops].sort((a, b) => a - b))
  await page.screenshot({ path: info.outputPath('order.png') })
  await page.getByRole('link', { name: /Connect an AI assistant/ }).click()
  await expect(page).toHaveURL(/\/mcp$/)

  const headers = { Authorization: `Bearer ${token}` }
  expect((await page.request.post(`${API}/test/assistant`, { headers })).ok()).toBe(true)
  await page.goto('/personal')
  const disconnect = page.getByRole('button', { name: 'Disconnect Claude' })
  await disconnect.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('personal.png') })

  // Kept on the device, so it is there without the server too.
  await page.route('**/v1/assistants', (route) => route.abort())
  await page.goto('/personal')
  await expect(disconnect).toBeVisible()
  await page.unroute('**/v1/assistants')

  // Losing the connection to our server must not look like it worked.
  await page.route('**/v1/assistants/*', (route) => route.abort())
  await disconnect.click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByText('Could not disconnect')).toBeVisible()
  // Escape closes the message, not the profile below it.
  await page.keyboard.press('Escape')
  await expect(page.getByText('Could not disconnect')).toHaveCount(0)
  await page.unroute('**/v1/assistants/*')

  await expect(disconnect).toBeEnabled()

  await disconnect.click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByText('No assistant is connected.')).toBeVisible()
  await page.route('**/v1/assistants', (route) => route.abort())
  await page.goto('/personal')
  await expect(page.getByText('No assistant is connected.')).toBeVisible()
  const left = await page.request.get(`${API}/v1/assistants`, { headers })
  expect(await left.json()).toEqual([])
})

test('a session and an assistant look and disconnect alike', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const token = await fakeSignIn(page, {
    sub: 'alike-user',
    email: 'alike@gmail.com',
    name: 'Alike User',
  })
  const headers = { Authorization: `Bearer ${token}` }
  // The same person on a phone, with cookies of its own.
  const phone = await request.newContext({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
  })
  const signedIn = await phone.post(`${API}/v1/auth/login`, { data: { credential: token } })
  expect(signedIn.ok()).toBe(true)
  expect((await phone.post(`${API}/test/assistant`, { headers })).ok()).toBe(true)

  // The list of sessions arrives with the sync.
  await page.goto('/money/home')
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('exptracker.sessions.alike-user')))
    .toContain('iPhone')
  await page.goto('/personal')
  await page.evaluate(() => Object.assign(window, { stillHere: true }))
  const sessions = page.getByRole('region', { name: 'Active sessions' })
  const assistants = page.getByRole('region', { name: 'Connected AI assistants' })
  const session = sessions.getByRole('listitem').filter({ hasText: 'iPhone' })
  const assistant = assistants.getByRole('listitem')
  await expect(sessions.getByText('This device')).toBeVisible()
  await expect(session).toContainText('Last active')
  await expect(assistant).toContainText('Last used')
  const button = { name: /^Disconnect / }
  const size = async (item: typeof session) => {
    const { x, width, height } = (await item.boundingBox())!
    // The panel may still be sliding in, which leaves tiny fractions.
    return [x, width, height].map(Math.round)
  }
  expect(await size(session.getByRole('button', button))).toEqual(
    await size(assistant.getByRole('button', button)),
  )
  expect(await size(session)).toEqual(await size(assistant))
  await page
    .getByText('Testimony & feedback')
    .evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.screenshot({ path: info.outputPath('alike.png') })

  for (const [item, path, shot] of [
    [assistant, '**/v1/assistants/*', 'busy-assistant.png'],
    [session, '**/v1/auth/sessions/*', 'busy-session.png'],
  ] as const) {
    let answer = () => {}
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route(path, async (route) => {
      await held
      await route.continue()
    })
    await item.getByRole('button', button).click()
    const dialog = page.getByRole('alertdialog')
    // Cancelling changes nothing.
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(item.getByRole('button', button)).toBeEnabled()
    await item.getByRole('button', button).click()
    await dialog.getByRole('button', { name: 'Disconnect' }).click()
    await expect(item).toHaveAttribute('aria-busy', 'true')
    await expect(item).toContainText('Disconnecting…')
    await expect(item.getByRole('button', button)).toBeDisabled()
    // Only that card waits.
    await expect(page.locator('[aria-busy=true]')).toHaveCount(1)
    await page
      .getByText('Testimony & feedback')
      .evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(300)
    await page.screenshot({ path: info.outputPath(shot) })
    answer()
    await expect(item).toHaveCount(0)
  }
  expect(await page.evaluate(() => 'stillHere' in window)).toBe(true)
  // It stays gone, and the phone is signed out.
  await page.goto('/personal')
  await expect(sessions.getByText('This device')).toBeVisible()
  await expect(session).toHaveCount(0)
  expect((await phone.post(`${API}/v1/auth/refresh`)).status()).toBe(401)
  await phone.dispose()
})
