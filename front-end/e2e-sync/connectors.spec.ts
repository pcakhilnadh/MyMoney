import { expect, test } from '@playwright/test'
import { fakeSignIn } from '../e2e/helpers'

const API = 'http://localhost:8001/api'

test('the Personal page lists connected assistants and disconnects them', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const token = await fakeSignIn(page, {
    sub: 'connector-user',
    email: 'connector@gmail.com',
    name: 'Connector User',
  })
  await page.goto('/personal')
  await expect(page.getByText('No assistant is connected.')).toBeVisible()
  await page.getByRole('link', { name: /MCP Connectors/ }).click()
  await expect(page).toHaveURL(/\/connectors$/)

  const headers = { Authorization: `Bearer ${token}` }
  expect((await page.request.post(`${API}/test/assistant`, { headers })).ok()).toBe(true)
  await page.goto('/personal')
  const disconnect = page.getByRole('button', { name: 'Disconnect Claude' })
  await disconnect.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('personal.png') })

  // Losing the connection to our server must not look like it worked.
  await page.route('**/v1/assistants/*', (route) => route.abort())
  await disconnect.click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByText('Could not disconnect')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.unroute('**/v1/assistants/*')

  await disconnect.click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByText('No assistant is connected.')).toBeVisible()
  const left = await page.request.get(`${API}/v1/assistants`, { headers })
  expect(await left.json()).toEqual([])
})
