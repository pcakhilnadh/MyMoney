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
  await expect(page.getByRole('button', { name: 'Add payment account' })).toBeVisible()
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

  // Edit category: a hidden category has no allocation until it's visible again.
  await page.getByRole('link', { name: 'Edit category' }).click()
  const visible = page.getByRole('switch', { name: 'Visible' })
  await expect(visible).toHaveAttribute('aria-checked', 'false')
  const allocation = page.getByRole('region', { name: 'Allocation' })
  await expect(allocation).toHaveCount(0)
  await visible.click()
  await expect(visible).toHaveAttribute('aria-checked', 'true')
  // Without a monthly total, it asks for one first.
  await expect(allocation).toContainText('Not set')
  await allocation.getByRole('link', { name: 'Set monthly budget' }).click()
  await page.getByRole('textbox', { name: 'Monthly budget' }).fill('500')
  await page.getByRole('button', { name: 'Save monthly budget' }).click()

  // With a ₹500 monthly total, the allocation's presets and slider work off it.
  const budgetAmount = allocation.getByRole('textbox', { name: 'Monthly budget' })
  await allocation.getByRole('button', { name: '20%', exact: true }).click()
  await expect(budgetAmount).toHaveValue('100')
  await allocation.getByRole('slider').focus()
  await page.keyboard.press('ArrowRight')
  await expect(budgetAmount).toHaveValue('105')
  await budgetAmount.fill('100')
  await expect(allocation).toContainText('Yearly budget₹1.2K')
  await expect(allocation).toContainText('Unallocated₹400')
  await allocation.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(allocation.getByRole('button', { name: 'Saved' })).toBeDisabled()

  // Free up returns it to unallocated; the category stays.
  await allocation.getByRole('button', { name: 'Free up' }).click()
  await expect(page.getByRole('alertdialog')).toContainText('Free up ₹100 from Test category?')
  await page.getByRole('alertdialog').getByRole('button', { name: 'Free up' }).click()
  await expect(budgetAmount).toHaveValue('')
  await expect(allocation.getByRole('button', { name: 'Free up' })).toHaveCount(0)
  await budgetAmount.fill('100')
  await allocation.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(allocation.getByRole('button', { name: 'Saved' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to Category' }).click()

  // The category page: the month's transactions open and come back.
  await expect(page.locator('dl').filter({ hasText: 'Monthly budget' })).toContainText(
    'Monthly budget₹100',
  )
  await expect(page.getByRole('img', { name: /Test category spending by month/ })).toBeVisible()
  await page.getByRole('button', { name: /Expense: Test category expense/ }).click()
  await expect(page.getByRole('heading', { name: 'Expense', exact: true })).toBeVisible()
  await expect(page.getByText('Test category expense')).toBeVisible()
  await page.getByRole('link', { name: 'Back to Category' }).click()
  await expect(page.getByRole('heading', { name: 'Test category', level: 1 })).toBeVisible()

  // Settings › Categories: the row shows the budget and opens the same category page.
  await page.goto('/money/settings/categories')
  await expect(page.getByText('Custom · ₹100/mo')).toBeVisible()
  await page.getByRole('link', { name: /^Test category/ }).click()
  await expect(page.getByRole('heading', { name: 'Test category', level: 1 })).toBeVisible()

  // Renaming carries the budget along.
  await page.getByRole('link', { name: 'Edit category' }).click()
  await page.getByRole('button', { name: 'Rename' }).click()
  const nameField = page.getByRole('textbox', { name: 'Category name' })
  await nameField.fill('Shopping')
  await expect(page.getByText('A category with this name already exists.')).toBeVisible()
  await nameField.fill('Renamed category')
  await page.getByRole('button', { name: 'Save name' }).click()
  await expect(page.getByRole('heading', { name: 'Renamed category', level: 1 })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Monthly budget' })).toHaveValue('100')

  // Hiding asks first, frees up the budget, and Allocate lists it under Hidden to show again.
  await page.getByRole('switch', { name: 'Visible' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('This also frees up its ₹100 monthly budget.')
  await dialog.getByRole('button', { name: 'Hide category' }).click()
  await expect(page.getByRole('switch', { name: 'Visible' })).toHaveAttribute(
    'aria-checked',
    'false',
  )
  // The old address of Allocate, when it was a tab.
  await page.goto('/money/budgets?view=allocate')
  await expect(page).toHaveURL(/\/money\/budgets\/allocate$/)
  const hidden = page.getByRole('region', { name: 'Hidden' })
  await expect(hidden.getByRole('link', { name: 'Renamed category' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Allocated' })).toHaveCount(0)
  await hidden.getByRole('button', { name: 'Show Renamed category' }).click()
  await expect(hidden.getByRole('link', { name: 'Renamed category' })).toHaveCount(0)
  await expect(hidden.getByRole('link', { name: 'Food & Dining' })).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'Spent, not allocated' }).getByRole('link', {
      name: 'Renamed category',
    }),
  ).toBeVisible()

  // Income categories open the same page, without budgets; Settings stays the current tab.
  await page.goto('/money/settings/categories')
  await page.getByRole('button', { name: 'Income', exact: true }).click()
  await page.getByRole('link', { name: /^Salary/ }).click()
  await expect(page).toHaveURL(/\/money\/categories\/[^/]+$/)
  await expect(page.getByRole('heading', { name: 'Salary', level: 1 })).toBeVisible()
  const incomeOverview = page.locator('dl').filter({ hasText: 'Monthly average' })
  await expect(incomeOverview).toContainText('Biggest month')
  await expect(incomeOverview).toContainText('Received in')
  await expect(incomeOverview).not.toContainText('Monthly budget')
  await expect(
    page
      .getByRole('navigation', { name: 'My Money navigation' })
      .getByRole('link', { name: 'Settings', exact: true }),
  ).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: 'Edit category' }).click()
  await expect(page).toHaveURL(/\/money\/categories\/[^/]+\/edit$/)
  await expect(page.getByRole('switch', { name: 'Visible' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Allocation' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to Category' }).click()
  await expect(page.getByRole('heading', { name: 'Salary', level: 1 })).toBeVisible()

  // Deleting the category takes its transactions and budget with it.
  await page.goto('/money/settings/categories')
  await page.getByRole('button', { name: 'Delete Renamed category' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete category' }).click()
  await expect(page.getByText('Renamed category')).toHaveCount(0)
  await page.goto('/money/transactions')
  await expect(page.getByText('Test category expense')).toHaveCount(0)
})

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } })

  test('the category list opens without the keyboard, which has a button', async ({ page }) => {
    await page.route('**/auth/refresh', (route) => route.abort())
    await page.route('**/auth/login', (route) => route.abort())
    await fakeSignIn(page)
    await page.goto('/money/expenses/new')
    const category = page.getByRole('combobox', { name: 'Category', exact: true })
    const options = page.getByRole('option')
    const button = page.getByRole('button', { name: 'Type with the keyboard' })

    await category.tap()
    await expect(options.first()).toBeVisible()
    await expect(category).toHaveAttribute('inputmode', 'none')
    await expect(button).toBeInViewport({ ratio: 1 })
    // In the corner of the screen, just above the bottom bar.
    const box = (await button.boundingBox())!
    const bar = (await page.getByRole('navigation', { name: 'My Money navigation' }).boundingBox())!
    expect(390 - box.x - box.width).toBeCloseTo(16, 0)
    expect(bar.y - box.y - box.height).toBeCloseTo(16, 0)
    // On top of the list, even where the two meet.
    await category.evaluate((input) => input.scrollIntoView({ block: 'center' }))
    await button.tap({ trial: true })
    // Picking needs no keyboard.
    await options.filter({ hasText: 'Housing' }).tap()
    await expect(category).toHaveValue('Housing')
    await expect(category).not.toBeFocused()
    await expect(options).toHaveCount(0)

    // The button lets the keyboard in, and the list stays, now filtered by what is typed.
    await category.tap()
    await button.tap()
    await expect(category).toBeFocused()
    await expect(category).not.toHaveAttribute('inputmode')
    // A shorter screen is what a page sees of a keyboard. The button is there when it is not.
    await page.setViewportSize({ width: 390, height: 480 })
    await expect(button).toHaveCount(0)
    await expect(options.first()).toBeInViewport()
    await page.keyboard.type('shop')
    await expect(options.first()).toHaveText('Shopping')
    // The field is clear of the bars and leaves room for the list above the keyboard.
    const top = (await category.boundingBox())!.y
    expect(top).toBeGreaterThan(100)
    expect(top).toBeLessThan(240)
    await category.tap()
    await expect(options.first()).toBeVisible()
    // Put away with the phone's own key, and called back.
    await page.setViewportSize({ width: 390, height: 800 })
    await expect(button).toBeVisible()
    await expect(options.first()).toHaveText('Shopping')
    await button.tap()
    await page.setViewportSize({ width: 390, height: 480 })
    await expect(button).toHaveCount(0)
    await options.first().tap()
    await page.setViewportSize({ width: 390, height: 800 })
    await expect(category).toHaveValue('Shopping')
    await expect(category).not.toBeFocused()
    await expect(page.getByText('Choose a category from the list')).toHaveCount(0)

    // Next time it is a list again.
    await category.tap()
    await expect(category).toHaveAttribute('inputmode', 'none')
    await expect(button).toBeVisible()

    // Only for transactions: elsewhere the field is typed in as usual.
    await page.goto('/money/budgets/edit')
    const budgetCategory = page.getByRole('combobox', { name: 'Category', exact: true })
    await budgetCategory.tap()
    await expect(options.first()).toBeVisible()
    await expect(budgetCategory).not.toHaveAttribute('inputmode')
    await expect(button).toHaveCount(0)
  })
})
