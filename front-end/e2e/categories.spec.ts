import { expect, test } from '@playwright/test'
import { chooseCategory, chooseOption, fakeSignIn } from './helpers'

test('category types, hiding, and expense-only budgets', async ({ page }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page, {
    sub: 'category-user',
    email: 'category@gmail.com',
    name: 'Category User',
  })

  await page.goto('/money/settings/categories')
  await expect(page.getByText('Food & Dining')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Delete Food & Dining' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Hide Food & Dining' }).click()
  await expect(page.getByText('Default · Hidden')).toBeVisible()

  await page.goto('/money/expenses/new')
  const category = page.getByRole('combobox', { name: 'Category', exact: true })
  await expect(category).toHaveValue('')
  await category.click()
  const categoryNames = await page.getByRole('option').allTextContents()
  expect(categoryNames).not.toContain('Food & Dining')
  expect(categoryNames).toEqual([...categoryNames].sort((a, b) => a.localeCompare(b)))
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Refund' }).click()
  await expect(page.getByText('Expense category')).toBeVisible()
  const refundCategory = page.getByRole('combobox', { name: 'Expense category', exact: true })
  await refundCategory.click()
  await expect(page.getByRole('option', { name: 'Food & Dining', exact: true })).toHaveCount(0)
  await expect(page.getByRole('option', { name: 'Shopping', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Income' }).click()
  await page.getByRole('combobox', { name: 'Category', exact: true }).click()
  await expect(page.getByRole('option', { name: 'Salary', exact: true })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Shopping', exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Transfer', exact: true }).click()
  await page.getByRole('combobox', { name: 'Category', exact: true }).click()
  await expect(page.getByRole('option', { name: 'Money Lent', exact: true })).toBeVisible()

  await page.goto('/money/settings/categories')
  await page.getByRole('button', { name: 'Add category' }).click()
  await expect(page.getByPlaceholder('New expense category')).toBeVisible()
  await page.getByPlaceholder('New expense category').fill('Test category')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText('Test category')).toBeVisible()

  await page.goto('/money/expenses/new')
  await page.getByRole('link', { name: 'Add account' }).click()
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill('Category test account')
  await page.getByRole('button', { name: 'Add Account' }).click()
  await page.goBack()
  await chooseOption(page, 'Paid from', 'Category test account')
  await page.getByLabel('Amount').fill('123.45')
  await page.getByLabel('Title').fill('Test category expense')
  await chooseCategory(page, 'Test category')
  await expect(page.getByRole('button', { name: 'Save Expense' })).toBeEnabled()
  await page.getByRole('button', { name: 'Save Expense' }).click()
  await expect(page).toHaveURL(/\/money\/transactions/)
  await expect(page.getByText('Test category expense')).toBeVisible()

  await page.goto('/money/settings/categories')
  await page.getByRole('button', { name: 'Hide Test category' }).click()
  await expect(page.getByRole('button', { name: 'Show Test category' })).toBeVisible()
  // Hidden and default-hidden categories can't be picked for a new budget.
  await page.goto('/money/budgets/edit')
  await page.getByRole('combobox', { name: 'Category', exact: true }).click()
  await expect(page.getByRole('option', { name: 'Shopping', exact: true })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Test category', exact: true })).toHaveCount(0)
  await expect(page.getByRole('option', { name: 'Food & Dining', exact: true })).toHaveCount(0)
  await page.keyboard.press('Escape')

  // Its spending still shows in the month, without a budget.
  await page.goto('/money/budgets')
  await page.getByRole('link', { name: /^Test category: .* spent, No budget$/ }).click()
  await expect(page.getByRole('heading', { name: 'Test category', level: 1 })).toBeVisible()
  await expect(page.getByText('Hidden', { exact: true })).toBeVisible()
  await expect(page.locator('dl').filter({ hasText: 'Monthly budget' })).toContainText(
    'Monthly budgetNot set',
  )
  await expect(page.getByRole('button', { name: /Expense: Test category expense/ })).toBeVisible()

  // A monthly budget can be set from the category page, even before a monthly total exists.
  await page.getByRole('link', { name: 'Set budget' }).click()
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('100')
  await page.getByRole('button', { name: 'Save budget' }).click()
  await expect(page.locator('dl').filter({ hasText: 'Monthly budget' })).toContainText(
    'Monthly budget₹100',
  )

  // With a ₹500 monthly total, the editor's presets and slider work off it.
  await page.goto('/money/budgets')
  await page.getByRole('button', { name: 'Set monthly budget' }).click()
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('500')
  await page.getByRole('button', { name: 'Save monthly budget' }).click()
  await expect(
    page.getByRole('region', { name: 'Over allocation' }).getByRole('link', {
      name: /^Test category: /,
    }),
  ).toBeVisible()
  await page.getByRole('link', { name: /^Test category: / }).click()
  await page.getByRole('link', { name: 'Edit budget' }).click()
  const budgetAmount = page.getByRole('textbox', { name: 'Monthly budget' })
  await page.getByRole('button', { name: '20%', exact: true }).click()
  await expect(budgetAmount).toHaveValue('100')
  await page.getByRole('slider').focus()
  await page.keyboard.press('ArrowRight')
  await expect(budgetAmount).toHaveValue('105')
  await budgetAmount.fill('100')
  await page.getByRole('button', { name: 'Save budget' }).click()

  // The category page: the month's transactions open and come back.
  await expect(page.locator('dl').filter({ hasText: 'Monthly budget' })).toContainText(
    'Monthly budget₹100',
  )
  await expect(page.getByRole('img', { name: /Test category spending by month/ })).toBeVisible()
  await page.getByRole('button', { name: /Expense: Test category expense/ }).click()
  await expect(page.getByRole('heading', { name: 'Test category expense' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to Category' }).click()
  await expect(page.getByRole('heading', { name: 'Test category', level: 1 })).toBeVisible()

  // Deleting the category takes its transactions and budget with it.
  await page.goto('/money/settings/categories')
  await page.getByRole('button', { name: 'Delete Test category' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete category' }).click()
  await expect(page.getByText('Test category')).toHaveCount(0)
  await page.goto('/money/transactions')
  await expect(page.getByText('Test category expense')).toHaveCount(0)
})
