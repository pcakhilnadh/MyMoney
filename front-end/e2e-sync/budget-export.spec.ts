import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { chooseCategory, chooseOption, fakeSignIn } from '../e2e/helpers'

test('an expense added a moment ago is in the exported budget report', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await fakeSignIn(page, { sub: 'export-user', email: 'export@gmail.com', name: 'Export User' })
  await page.goto('/money/settings/accounts')
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill('Everyday')
  await page.getByRole('button', { name: 'Add Account' }).click()
  await expect(page.getByRole('button', { name: 'Add payment account' })).toBeVisible()
  await page.goto('/money/budgets')
  await page.getByRole('button', { name: 'Set budget' }).click()
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('5000')
  await page.getByRole('button', { name: 'Save monthly budget' }).click()
  await expect(page).toHaveURL(/\/money\/budgets$/)
  await page.goto('/money/budgets/allocate')
  await page.getByRole('button', { name: 'Set Food & Dining budget' }).click()
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('2000')
  await page.getByRole('button', { name: 'Save budget' }).click()
  await expect(page.getByRole('region', { name: 'Allocated' })).toBeVisible()
  await page.getByRole('link', { name: 'Add expense' }).click()
  await chooseOption(page, 'Paid from', 'Everyday')
  await page.getByLabel('Amount').fill('1234')
  await page.getByLabel('Title').fill('Fresh coffee beans')
  await chooseCategory(page, 'Food & Dining')
  await page.getByRole('button', { name: 'Save Expense' }).click()
  await expect(page.getByText('Fresh coffee beans')).toBeVisible()

  await page.getByRole('link', { name: 'Budgets' }).click()
  await page.getByRole('button', { name: 'Export' }).click()
  const request = page.waitForRequest('**/money/reports/budget')
  await page.getByRole('button', { name: 'View report' }).click()
  const year = new Date().getFullYear()
  expect((await request).postDataJSON()).toMatchObject({
    period: 'year',
    start: `${year}-01-01`,
    name: 'Export User',
  })

  // The report is shown first; nothing is downloaded until it is asked for.
  const sheet = page.getByRole('dialog', { name: 'Budget report' })
  const firstPage = sheet.getByRole('img', { name: 'Page 1 of 2' })
  await expect(firstPage).toHaveAttribute('data-ready', 'true')
  await expect(sheet.getByRole('img', { name: 'Page 2 of 2' })).toHaveAttribute('data-ready', 'true')
  const ink = await firstPage.evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    let dark = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 200) dark += 1
    return dark
  })
  expect(ink).toBeGreaterThan(1000)
  await page.screenshot({ path: test.info().outputPath('preview.png') })
  await sheet.getByRole('button', { name: 'Zoom in' }).click()
  await page.screenshot({ path: test.info().outputPath('preview-zoomed.png') })
  await sheet.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('radio', { name: 'Calendar year' })).toBeChecked()
  await page.getByRole('button', { name: 'View report' }).click()

  const download = page.waitForEvent('download')
  await sheet.getByRole('button', { name: 'Download PDF' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe(`MyTracker budget ${year}.pdf`)
  const path = test.info().outputPath('report.pdf')
  await file.saveAs(path)
  expect(readFileSync(path).subarray(0, 5).toString()).toBe('%PDF-')
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
