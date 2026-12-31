import { expect, test } from '@playwright/test'
import { chooseCategory, chooseOption, fakeSignIn } from '../e2e/helpers'

const alice = { sub: 'g-alice', email: 'alice@gmail.com', name: 'Alice A' }
const bob = { sub: 'g-bob', email: 'bob@gmail.com', name: 'Bob B' }

test('create group, invite by email, join, split expense, see balances, settle', async ({
  browser,
}) => {
  const a = await (await browser.newContext()).newPage()
  const b = await (await browser.newContext()).newPage()
  await fakeSignIn(a, alice)
  await fakeSignIn(b, bob)

  await a.goto('/settings/accounts')
  await a.getByRole('button', { name: 'Add payment account' }).click()
  await a.getByPlaceholder('e.g., ICICI Bank').fill('Checking')
  await a.getByRole('button', { name: 'Add Account' }).click()
  await expect(a.getByRole('button', { name: 'Add payment account' })).toBeVisible()

  // Bob signs in once so his profile exists
  await b.goto('/groups')
  await expect(b.getByText('No groups yet')).toBeVisible()

  // Alice creates a group and adds Bob by email
  await a.goto('/groups')
  await a.getByRole('button', { name: 'Add group' }).click()
  await a.getByPlaceholder('Group name').fill('Goa Trip')
  await a.getByRole('button', { name: 'Create Group' }).click()
  await a.getByText('Goa Trip').click()
  await a.getByRole('button', { name: 'Members' }).click()
  await a.getByPlaceholder('Add by email').fill('Bob@gmail.com')
  await a.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(a.getByText('bob@gmail.com', { exact: true })).toBeVisible()

  // Bob sees the invitation and joins; his Google name is captured
  await b.goto('/groups')
  // The invitation comes first; the form below it has a Join button of its own.
  await expect(b.getByText('You have been invited')).toBeVisible()
  await b.getByRole('button', { name: 'Join' }).first().click()
  await expect(b.getByText('Goa Trip', { exact: true })).toBeVisible()
  await b.getByText('Goa Trip', { exact: true }).click()
  await b.getByRole('button', { name: 'Members' }).click()
  await expect(b.getByText('Bob B')).toBeVisible()

  // Alice adds a 600 expense split equally
  await a.getByRole('button', { name: 'Expenses' }).click()
  await a.getByRole('link', { name: 'Add group expense' }).click()
  await expect(a.getByLabel('Group', { exact: true })).toContainText('Goa Trip')
  await chooseOption(a, 'Paid from', 'Checking')
  await a.getByPlaceholder('0').fill('600')
  await a.getByLabel('Title').fill('Hotel')
  await expect(a.getByRole('button', { name: 'Save and Split' })).toBeDisabled()
  await chooseCategory(a, 'Food & Dining')
  await expect(a.getByRole('button', { name: 'Save and Split' })).toBeEnabled()
  await a.getByRole('button', { name: 'Save and Split' }).click()
  await expect(a.getByText('Hotel')).toBeVisible()

  // Bob owes 300
  await b.reload()
  await b.getByRole('button', { name: 'Balances' }).click()
  await expect(b.getByText('You owe Alice A')).toBeVisible()
  await expect(b.getByText('₹300.00').first()).toBeVisible()

  // Bob pays back 100
  await chooseOption(b, 'Pay to', 'Alice A')
  await b.getByPlaceholder('0').fill('100')
  await b.getByRole('button', { name: 'Record Settlement' }).click()
  await expect(b.getByText('₹200.00').first()).toBeVisible()

  await b.getByRole('button', { name: 'Members' }).click()
  await b.getByRole('button', { name: 'Leave Group' }).click()
  await b.getByRole('alertdialog', { name: /Goa Trip/ }).getByRole('button', { name: 'Leave group' }).click()
  await expect(b).toHaveURL(/\/groups$/)
  await expect(b.getByText('No groups yet')).toBeVisible()

  await a.reload()
  await a.getByRole('button', { name: 'Members' }).click()
  await expect(a.getByText('bob@gmail.com · member · Left')).toBeVisible()
  await a.getByRole('button', { name: 'Invite again' }).click()
  await expect(a.getByText('Invited', { exact: true })).toBeVisible()

  let releaseDelete = () => {}
  let notifyDeleteRequested = () => {}
  const deleteResponseGate = new Promise<void>((resolve) => {
    releaseDelete = resolve
  })
  const deleteRequested = new Promise<void>((resolve) => {
    notifyDeleteRequested = resolve
  })
  await a.route('**/money/groups/*', async (route) => {
    if (route.request().method() === 'DELETE' && !route.request().url().endsWith('/members/me')) {
      notifyDeleteRequested()
      await deleteResponseGate
    }
    await route.continue()
  })
  await a.getByRole('button', { name: 'Delete Group' }).click()
  await a.getByRole('alertdialog', { name: /Goa Trip/ }).getByRole('button', { name: 'Delete group' }).click()
  await deleteRequested
  try {
    await expect(a).toHaveURL(/\/groups$/)
    await expect(a.getByText('No groups yet')).toBeVisible()
  } finally {
    releaseDelete()
  }
  await expect(a.getByText('No groups yet')).toBeVisible()
})

test('restore a group and report an error when its deletion fails', async ({ page }) => {
  await fakeSignIn(page, {
    sub: 'g-delete-failure',
    email: 'delete-failure@gmail.com',
    name: 'Delete Failure',
  })
  await page.goto('/groups')
  await page.getByRole('button', { name: 'Add group' }).click()
  await page.getByPlaceholder('Group name').fill('Keep This Group')
  await page.getByRole('button', { name: 'Create Group' }).click()
  await page.getByText('Keep This Group').click()

  await page.route('**/money/groups/*', async (route) => {
    if (route.request().method() === 'DELETE' && !route.request().url().endsWith('/members/me')) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Delete failed' }),
      })
      return
    }
    await route.continue()
  })
  await page.getByRole('button', { name: 'Delete Group' }).click()
  await page.getByRole('alertdialog', { name: /Keep This Group/ }).getByRole('button', { name: 'Delete group' }).click()

  await expect(page).toHaveURL(/\/groups$/)
  await expect(page.getByRole('alert')).toContainText('Delete failed')
  await expect(page.getByText('Keep This Group')).toBeVisible()
})
