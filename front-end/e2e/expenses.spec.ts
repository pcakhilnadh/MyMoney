import { expect, test } from '@playwright/test'
import { chooseCategory, chooseOption, fakeSignIn, expandAccountGroups } from './helpers'

test('add, list, budget, delete — works offline', async ({ page, context }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page)
  await page.goto('/money/home')
  await expect(page.getByRole('link', { name: 'Spending overview' })).toContainText(
    'Nothing spent yet',
  )
  await context.setOffline(true) // local-first: no network needed from here

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('link', { name: 'Add account' }).click()
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill('Everyday')
  await page.getByRole('button', { name: 'Add Account' }).click()
  await expect(page.getByRole('button', { name: 'Add payment account' })).toBeVisible()
  await page.goBack()
  await chooseOption(page, 'Paid from', 'Everyday')
  await expect(page.getByLabel('Paid from')).toContainText('Everyday')
  await page.getByLabel('Amount').pressSequentially('250.50')
  await expect(page.getByLabel('Amount')).toHaveValue('250.50')
  await page.getByLabel('Title').fill('Lunch')
  await page.getByLabel('Merchant').fill('Amazon')
  // Leaving the title guesses the category from it; the user can still change it.
  await page.getByLabel('Long Description').fill('Lunch during a work break')
  await expect(page.getByRole('combobox', { name: 'Category', exact: true })).toHaveValue(
    'Food & Dining',
  )
  await expect(page.getByText('Suggested from the title — change it if you like.')).toBeVisible()
  await expect(page.getByText('✓ All set — ready to save')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save Expense' })).toBeEnabled()
  await page.getByRole('button', { name: 'Save Expense' }).click()

  await expect(page).toHaveURL(/\/money\/transactions/)
  await expect(page.getByText('Lunch', { exact: true })).toBeVisible()
  const now = new Date()
  const monthName = (date: Date) =>
    date.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  // "September 2026" is "Sep 2026" in the month row.
  const shortName = (label: string) => `${label.slice(0, 3)} ${label.slice(-4)}`
  const currentLabel = monthName(now)
  const previousLabel = monthName(new Date(now.getFullYear(), now.getMonth() - 1, 1))
  const summary = page.getByRole('group', { name: 'Monthly transaction summary' })
  await expect(page.getByRole('button', { name: 'Choose month' })).toHaveText(
    shortName(currentLabel),
  )
  await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled()
  await expect(summary).toContainText('₹250.50')
  await expect(summary).toContainText('Spent')
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.getByRole('button', { name: 'Choose month' })).toHaveText(
    shortName(previousLabel),
  )
  await expect(page.getByText(`No transactions in ${previousLabel}`)).toBeVisible()
  await expect(summary).not.toContainText('₹250.50')
  await page.getByRole('button', { name: 'Choose month' }).click()
  await page.getByRole('button', { name: 'Jump to this month' }).click()
  await expect(page.getByRole('button', { name: 'Choose month' })).toHaveText(
    shortName(currentLabel),
  )
  await page.getByRole('button', { name: 'Choose month' }).click()
  // In January, last month is a year back.
  if (now.getMonth() === 0) await page.getByRole('button', { name: 'Previous year' }).click()
  await page.getByRole('button', { name: previousLabel, exact: true }).click()
  await expect(page.getByText(`No transactions in ${previousLabel}`)).toBeVisible()
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page.getByText('Lunch', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Expense: Lunch/ }).click()
  await expect(page.getByText('Amazon')).toBeVisible()
  await expect(page.getByText('Lunch during a work break')).toBeVisible()
  await expect(page.getByText('₹250.50')).toBeVisible()
  await expect(page.getByText('Context')).toHaveCount(0)
  // Editing is the form it was added with, filled in.
  const edit = page.getByRole('button', { name: 'Edit transaction' })
  const saveButton = page.getByRole('button', { name: 'Save changes' })
  const category = page.getByRole('combobox', { name: 'Category', exact: true })
  const shown = page.getByRole('heading', { name: 'Expense', exact: true })
  await edit.click()
  await expect(page.getByRole('heading', { name: 'Edit expense' })).toBeVisible()
  await expect(page.getByLabel('Title')).toHaveValue('Lunch')
  await expect(page.getByLabel('Amount')).toHaveValue('250.50')
  await expect(category).toHaveValue('Food & Dining')
  await expect(page.getByLabel('Paid from')).toContainText('Everyday')
  // The type is settled, and so is who it is shared with.
  await expect(page.getByRole('button', { name: 'Income', exact: true })).toHaveCount(0)
  await expect(page.getByText('Transaction context')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Scan a bill' })).toHaveCount(0)
  // Back and Cancel leave the form without saving, and stay on the transaction.
  for (const leave of ['Back', 'Cancel']) {
    await page.getByLabel('Title').fill('Not kept')
    await page.getByRole('button', { name: leave, exact: true }).click()
    await expect(shown).toBeVisible()
    await expect(page.getByText('Lunch', { exact: true })).toBeVisible()
    await edit.click()
  }
  // A title is needed; another one doesn't guess the category again.
  await page.getByLabel('Title').fill('')
  await expect(page.getByText('Still needed: Title')).toBeVisible()
  await expect(saveButton).toBeDisabled()
  await page.getByLabel('Title').fill('Taxi home')
  await page.getByLabel('Long Description').click()
  await expect(category).toHaveValue('Food & Dining')
  await chooseCategory(page, 'Transportation')
  await page.getByLabel('Merchant').fill('Adjusted merchant')
  await page.getByLabel('Long Description').fill('Updated long description')
  await saveButton.click()
  await expect(shown).toBeVisible()
  for (const value of [
    'Taxi home',
    'Transportation',
    'Adjusted merchant',
    'Updated long description',
  ])
    await expect(page.getByText(value, { exact: true })).toBeVisible()

  await edit.click()
  await chooseCategory(page, 'Food & Dining')
  await page.getByLabel('Title').fill('Lunch')
  await page.getByLabel('Merchant').fill('Amazon')
  await saveButton.click()
  await expect(shown).toBeVisible()

  await page.getByRole('link', { name: 'Back to Transactions' }).click()
  await page.getByRole('button', { name: 'Add transaction' }).click()
  await expect(page).toHaveURL(/\/money\/expenses\/new/)
  await page.getByLabel('Merchant').click()
  await expect(page.getByRole('option', { name: 'Amazon', exact: true })).toBeVisible()
  await page.goBack()
  await page.getByRole('button', { name: 'Filter transactions' }).click()
  await page.getByRole('menuitemradio', { name: 'Groups' }).click()
  await expect(page.getByText('Lunch', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Filter transactions' })).toContainText('Groups')
  await page.getByRole('button', { name: 'Filter transactions' }).click()
  await page.getByRole('menuitemradio', { name: 'Personal' }).click()
  await expect(page.getByText('Lunch', { exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Home' }).click()
  await expect(page.getByText('₹250.50').first()).toBeVisible()

  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: 'Budgets' }).click()
  // Categories cannot be allocated until a monthly budget is set.
  await expect(page.getByRole('button', { name: 'Set Food & Dining budget' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Set budget' }).click()
  await page.getByPlaceholder('0').fill('5000')
  await page.getByRole('button', { name: 'Save monthly budget' }).click()
  await page.getByRole('button', { name: 'Allocate', exact: true }).click()
  await page.getByRole('button', { name: 'Set Food & Dining budget' }).click()
  await expect(page.getByPlaceholder('Name (optional)')).toHaveCount(0)
  // The form is inline in the category card; it does not offer a category picker.
  await expect(page.getByLabel('Category')).toHaveCount(0)
  await page.getByPlaceholder('0').fill('6000')
  // Going over the monthly total warns but does not block saving.
  await expect(page.getByText(/^Over-allocated: .*₹1,000\.00 more/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save budget' })).toBeEnabled()
  await page.getByPlaceholder('0').fill('1000')
  await expect(page.getByText(/^Over-allocated/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Save budget' }).click()
  const main = page.locator('main')
  await expect(main).toContainText('₹1K of ₹5K a month allocated to 1 category')
  await expect(page.getByRole('region', { name: 'Allocated', exact: true })).toContainText(
    '₹251 spent this month',
  )

  await page.getByRole('button', { name: 'Edit Food & Dining budget' }).click()
  await page.getByPlaceholder('0').fill('2000')
  await page.getByRole('button', { name: 'Save budget' }).click()
  await expect(main).toContainText('₹2K of ₹5K a month allocated to 1 category')

  await page.getByRole('button', { name: 'Edit Food & Dining budget' }).click()
  await page.getByRole('button', { name: 'Free up Food & Dining budget' }).click()
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: /Free up/ })
    .click()
  await expect(main).toContainText('₹0 of ₹5K a month allocated to 0 categories')

  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: 'Payment Account' }).click()
  await expandAccountGroups(page)
  await page.getByRole('heading', { name: 'Everyday' }).click()
  await expect(page.getByText('Lunch', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Expense: Lunch/ })).toBeVisible()
  await expect(page.getByText('₹250.50').first()).toBeVisible()
  await page.getByRole('button', { name: /Expense: Lunch/ }).click()
  await expect(page.getByText('Amazon')).toBeVisible()
  await page.getByRole('link', { name: 'Back to Account' }).click()

  await page.getByRole('link', { name: 'Ledger' }).click()
  await page.getByRole('button', { name: /Expense: Lunch/ }).click()
  await page.getByRole('button', { name: 'Delete transaction' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete transaction' }).click()
  await expect(page.getByText(/No transactions in/)).toBeVisible()
})

test('capture income and transfers from the add-transaction flow', async ({ page, context }) => {
  await page.route('**/auth/refresh', (route) => route.abort())
  await page.route('**/auth/login', (route) => route.abort())
  await fakeSignIn(page)
  await page.goto('/money/home')
  await context.setOffline(true)

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('link', { name: 'Add account' }).click()
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill('Checking')
  await page.getByRole('button', { name: 'Add Account' }).click()
  await expandAccountGroups(page)
  await expect(page.getByRole('heading', { name: 'Checking' })).toBeVisible()
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill('Savings')
  await page.getByRole('button', { name: 'Add Account' }).click()
  await expect(page.getByRole('heading', { name: 'Savings' })).toBeVisible()

  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill('Fixed Deposit')
  await chooseOption(page, 'Account type', 'Deposit')
  await page.getByRole('button', { name: 'Add Account' }).click()
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill('Personal Loan')
  await chooseOption(page, 'Account type', 'Loan')
  await page.getByRole('button', { name: 'Add Account' }).click()
  await page.getByRole('button', { name: 'Add payment account' }).click()
  await page.getByPlaceholder('e.g., ICICI Bank').fill('Visa')
  await chooseOption(page, 'Account type', 'Credit Card')
  await page.getByRole('button', { name: 'Add Account' }).click()
  await expect(page.getByRole('button', { name: 'Add payment account' })).toBeVisible()

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByLabel('Paid from').click()
  await expect(page.getByRole('option')).toHaveText(['Checking', 'Savings', 'Visa'])
  await page.getByRole('option', { name: 'Visa', exact: true }).click()
  await page.getByRole('button', { name: 'Income' }).click()
  await page.getByLabel('Title').fill('Payday')
  await chooseCategory(page, 'Salary')
  await page.getByPlaceholder('0').fill('2500')
  await page.getByLabel('Received into').click()
  await expect(page.getByRole('option')).toHaveText(['Checking', 'Savings', 'Visa'])
  await page.getByRole('option', { name: 'Checking', exact: true }).click()
  await expect(page.getByLabel('Received into')).toContainText('Checking')
  await page.getByRole('button', { name: 'Save Income' }).click()
  await expect(page.getByText('Payday')).toBeVisible()
  await page.getByRole('button', { name: /Income: Payday/ }).click()
  await page.getByRole('button', { name: 'Edit transaction' }).click()
  await page.getByLabel('Received into').click()
  await expect(page.getByRole('option')).toHaveText(['Checking', 'Savings', 'Visa'])
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('link', { name: 'Back to Transactions' }).click()

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('button', { name: 'Refund', exact: true }).click()
  await chooseCategory(page, 'Food & Dining', 'Expense category')
  await page.getByLabel('Title').fill('Returned meal')
  await page.getByPlaceholder('0').fill('250')
  await chooseOption(page, 'Received into', 'Checking')
  await expect(page.getByLabel('Received into')).toContainText('Checking')
  await page.getByRole('button', { name: 'Save Refund' }).click()
  await expect(page.getByText('Returned meal')).toBeVisible()

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('button', { name: 'Transfer', exact: true }).click()
  await chooseCategory(page, 'Savings & Investments')
  await page.getByLabel('Title').fill('Move to savings')
  await page.getByPlaceholder('0').fill('1000')
  await page.getByLabel('From account').click()
  await expect(page.getByRole('option')).toHaveText([
    'Checking',
    'Fixed Deposit',
    'Personal Loan',
    'Savings',
    'Visa',
  ])
  await page.getByRole('option', { name: 'Checking', exact: true }).click()
  await expect(page.getByLabel('From account')).toContainText('Checking')
  await page.getByLabel('To account').click()
  await expect(page.getByRole('option')).toHaveText([
    'Fixed Deposit',
    'Personal Loan',
    'Savings',
    'Visa',
  ])
  await page.getByRole('option', { name: 'Savings', exact: true }).click()
  await expect(page.getByLabel('To account')).toContainText('Savings')
  await page.getByRole('button', { name: 'Save Transfer' }).click()
  await expect(page.getByText('Move to savings')).toBeVisible()

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('button', { name: 'Transfer', exact: true }).click()
  await chooseCategory(page, 'Money Borrow')
  await page.getByLabel('Title').fill('Borrow from Alex')
  await page.getByPlaceholder('0').fill('500')
  await chooseOption(page, 'To account', 'Checking')
  await page.getByRole('button', { name: 'Save Transfer' }).click()

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('button', { name: 'Transfer', exact: true }).click()
  await chooseCategory(page, 'Loan Repayment')
  await page.getByLabel('Title').fill('Repay Alex')
  await page.getByPlaceholder('0').fill('100')
  await chooseOption(page, 'From account', 'Checking')
  await page.getByRole('button', { name: 'Save Transfer' }).click()

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('button', { name: 'Transfer', exact: true }).click()
  await chooseCategory(page, 'Money Lent')
  await page.getByLabel('Title').fill('Lend to Sam')
  await page.getByPlaceholder('0').fill('300')
  await chooseOption(page, 'From account', 'Checking')
  await page.getByRole('button', { name: 'Save Transfer' }).click()

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('button', { name: 'Transfer', exact: true }).click()
  await chooseCategory(page, 'Loan Collection')
  await page.getByLabel('Title').fill('Sam repaid')
  await page.getByPlaceholder('0').fill('50')
  await chooseOption(page, 'To account', 'Checking')
  await page.getByRole('button', { name: 'Save Transfer' }).click()

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('button', { name: 'Transfer', exact: true }).click()
  await chooseCategory(page, 'Pocket Money')
  await page.getByLabel('Title').fill('Pocket money given')
  await page.getByPlaceholder('0').fill('25')
  await chooseOption(page, 'From account', 'Checking')
  await page.getByRole('button', { name: 'Save Transfer' }).click()

  await page.getByRole('link', { name: 'Add expense' }).click()
  await page.getByRole('button', { name: 'Transfer', exact: true }).click()
  await chooseCategory(page, 'Pocket Money')
  await page.getByRole('button', { name: 'To', exact: true }).click()
  await page.getByLabel('Title').fill('Pocket money received')
  await page.getByPlaceholder('0').fill('15')
  await chooseOption(page, 'To account', 'Checking')
  await page.getByRole('button', { name: 'Save Transfer' }).click()

  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: 'Payment Account' }).click()
  await expandAccountGroups(page)
  await page.getByRole('heading', { name: 'Checking' }).click()
  await expect(page.getByText('Current balance')).toBeVisible()
  await expect(page.getByText('₹1,890.00')).toBeVisible()
})
