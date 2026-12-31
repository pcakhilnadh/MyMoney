import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppDB, db } from './db'
import { clearLocalDatabase } from './clear'
import { foodDb, moveFoodData } from '@/food/db'
import type { MealLog } from './types'
import {
  accountsRepo,
  categoriesRepo,
  mealLogsRepo,
  merchantsRepo,
  transactionsRepo,
} from './repos'
import { seedIfEmpty } from './seed'
import { DEFAULT_CATEGORIES, formatMinor, normalizeMoneyInput, toMinor } from '@/lib/money'

const base = {
  account_id: '',
  transfer_to_account_id: null,
  category_id: null,
  group_id: null,
  context: 'personal' as const,
  transaction_type: 'expense' as const,
  long_description: null,
  merchant: null,
  currency: 'INR',
  notes: null,
  is_shared: false,
  split_method: null,
}

beforeEach(async () => {
  await Promise.all([...db.tables, ...foodDb.tables].map((t) => t.clear()))
})

const mealLog = (overrides: Partial<MealLog> = {}): MealLog => ({
  id: 'meal-1',
  entry_date: '2026-10-01',
  meal: 'breakfast',
  food_id: 'egg',
  food_name: 'Egg',
  weight_g: 50,
  calories: 75,
  protein: 6,
  carbs: 1,
  fat: 5,
  calories_100g: 150,
  protein_100g: 12,
  carbs_100g: 2,
  fat_100g: 10,
  image: null,
  version: 1,
  sync_state: 'pending',
  status: 'active',
  created_at: '2026-10-01T00:00:00.000Z',
  updated_at: '2026-10-01T00:00:00.000Z',
  ...overrides,
})

it('removes food and habit stores when upgrading local databases', async () => {
  const name = `tracking-reset-${crypto.randomUUID()}`
  const legacy = new Dexie(name)
  legacy.version(7).stores({
    food_entries: 'id, entry_date, meal, status, sync_state, [entry_date+meal]',
    food_library: 'id, &normalized_name, name, status, sync_state',
    habits: 'id, status, sync_state',
    habit_logs: 'id, habit_id, logged_on, status, sync_state, [habit_id+logged_on]',
  })
  await legacy.open()
  await legacy.table('food_entries').add({ id: 'old-entry' })
  await legacy.table('food_library').add({ id: 'old-food' })
  await legacy.table('habits').add({ id: 'old-habit' })
  await legacy.table('habit_logs').add({ id: 'old-habit-log' })
  legacy.close()

  const upgraded = new AppDB(name)
  try {
    await upgraded.open()
    const tableNames = upgraded.tables.map((table) => table.name)
    for (const tableName of ['food_entries', 'food_library', 'habits', 'habit_logs', 'food_cache'])
      expect(tableNames).not.toContain(tableName)
    expect(tableNames).toContain('meal_logs')
    expect(tableNames).toContain('food_settings')
  } finally {
    upgraded.close()
    await Dexie.delete(name)
  }
})

it('keeps meal logs and the goal in the My Food database and clears them on sign-out', async () => {
  await foodDb.meal_logs.put(mealLog())
  await foodDb.food_settings.put({ key: 'goal', calories: 1800 })
  expect((await foodDb.meal_logs.get('meal-1'))?.food_name).toBe('Egg')
  expect((await foodDb.food_settings.get('goal'))?.calories).toBe(1800)
  await clearLocalDatabase()
  expect(await foodDb.meal_logs.count()).toBe(0)
  expect(await foodDb.food_settings.count()).toBe(0)
})

it('moves My Food out of the shared database once, keeping unsynced changes', async () => {
  // Already pulled into the new database, and still synced there.
  await foodDb.meal_logs.put(mealLog({ id: 'pulled', sync_state: 'synced', food_name: 'Server' }))
  await foodDb.food_settings.put({ key: 'goal', calories: 2000 })
  await db.meal_logs.bulkPut([
    mealLog({ id: 'pending', food_name: 'Unsynced' }),
    mealLog({ id: 'pulled', sync_state: 'synced', food_name: 'Stale' }),
  ])
  await db.food_settings.put({ key: 'goal', calories: 1800 })

  await moveFoodData()

  expect((await foodDb.meal_logs.get('pending'))?.food_name).toBe('Unsynced')
  expect((await foodDb.meal_logs.get('pulled'))?.food_name).toBe('Server')
  expect((await foodDb.food_settings.get('goal'))?.calories).toBe(2000)
  expect(await db.meal_logs.count()).toBe(0)
  expect(await db.food_settings.count()).toBe(0)
})

describe('repository', () => {
  it('does not partially save a meal if one row fails', async () => {
    const randomUUID = vi
      .spyOn(crypto, 'randomUUID')
      .mockReturnValue('aaaaaaaa-0000-0000-0000-000000000001')
    const item = {
      entry_date: '2026-10-01',
      meal: 'breakfast' as const,
      food_id: 'egg',
      food_name: 'Egg',
      weight_g: 50,
      calories: 75,
      protein: 6,
      carbs: null,
      fat: null,
      calories_100g: 150,
      protein_100g: 12,
      carbs_100g: null,
      fat_100g: null,
      image: null,
    }
    try {
      await expect(mealLogsRepo.createMany([item, item])).rejects.toThrow()
      expect(await foodDb.meal_logs.count()).toBe(0)
    } finally {
      randomUUID.mockRestore()
    }
  })

  it('atomically replaces and clears default accounts', async () => {
    const data = {
      name: 'First',
      account_type: 'bank' as const,
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: true,
    }
    const first = await accountsRepo.create(data)
    const second = await accountsRepo.create({ ...data, name: 'Second' })
    expect((await accountsRepo.get(first.id))?.is_default).toBe(false)
    expect((await accountsRepo.get(first.id))?.version).toBe(2)
    expect((await accountsRepo.get(second.id))?.is_default).toBe(true)
    await accountsRepo.update(first.id, { is_default: true })
    expect((await accountsRepo.get(second.id))?.is_default).toBe(false)
    await accountsRepo.update(first.id, { status: 'archived' })
    expect((await accountsRepo.get(first.id))?.is_default).toBe(false)
    await expect(accountsRepo.update(first.id, { is_default: true })).rejects.toThrow(
      'Only active accounts',
    )
    await accountsRepo.update(second.id, { is_default: true })
    await accountsRepo.remove(second.id)
    expect((await db.accounts.get(second.id))?.is_default).toBe(false)
  })

  it('creates pending records and bumps version on update', async () => {
    const account = await accountsRepo.create({
      name: 'Everyday',
      account_type: 'bank',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: false,
    })

    const t = await transactionsRepo.create({
      ...base,
      account_id: account.id,
      title: 'Tea',
      amount_minor: 2000,
      transaction_date: '2026-10-01T00:00:00Z',
    })
    expect(t.sync_state).toBe('pending')
    const u = await transactionsRepo.update(t.id, { amount_minor: 2500 })
    expect(u.version).toBe(2)
  })

  it('stores merchant names once per signed-in user', async () => {
    await merchantsRepo.ensure('Amazon')
    await merchantsRepo.ensure(' amazon ')
    expect((await merchantsRepo.list()).map((merchant) => merchant.name)).toEqual(['Amazon'])
  })

  it('soft-deletes and hides from list', async () => {
    const account = await accountsRepo.create({
      name: 'Everyday',
      account_type: 'bank',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: false,
    })
    const t = await transactionsRepo.create({
      ...base,
      account_id: account.id,
      title: 'x',
      amount_minor: 100,
      transaction_date: '2026-10-01T00:00:00Z',
    })
    await transactionsRepo.remove(t.id)
    expect(await transactionsRepo.list()).toHaveLength(0)
    expect((await db.transactions.get(t.id))?.status).toBe('deleted')
  })

  it('sorts newest first', async () => {
    const account = await accountsRepo.create({
      name: 'Everyday',
      account_type: 'bank',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: false,
    })
    for (const d of ['2026-10-01', '2026-10-03', '2026-10-02'])
      await transactionsRepo.create({
        ...base,
        account_id: account.id,
        title: d,
        amount_minor: 100,
        transaction_date: d,
      })
    const l = await transactionsRepo.listByDate()
    expect(l.map((t) => t.title)).toEqual(['2026-10-03', '2026-10-02', '2026-10-01'])
  })

  it('sorts transactions at the same time by latest save first', async () => {
    const account = await accountsRepo.create({
      name: 'Everyday',
      account_type: 'bank',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: false,
    })
    const savedEarlier = await transactionsRepo.create({
      ...base,
      account_id: account.id,
      title: 'Saved earlier',
      amount_minor: 100,
      transaction_date: '2026-10-01T06:00:00Z',
    })
    const savedLater = await transactionsRepo.create({
      ...base,
      account_id: account.id,
      title: 'Saved later',
      amount_minor: 100,
      transaction_date: '2026-10-01T06:00:00Z',
    })
    await db.transactions.update(savedEarlier.id, {
      created_at: '2026-10-01T09:00:00Z',
      updated_at: '2026-10-01T23:00:00Z',
    })
    await db.transactions.update(savedLater.id, {
      created_at: '2026-10-01T10:00:00Z',
      updated_at: '2026-10-01T08:00:00Z',
    })

    expect((await transactionsRepo.listByDate()).map((transaction) => transaction.title)).toEqual([
      'Saved later',
      'Saved earlier',
    ])
    expect(
      (await transactionsRepo.listByDateRange('2026-10-01', '2026-11-01')).map(
        (transaction) => transaction.title,
      ),
    ).toEqual(['Saved later', 'Saved earlier'])
  })

  it('lists active transaction ranges and detects older records', async () => {
    const account = await accountsRepo.create({
      name: 'Everyday',
      account_type: 'bank',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: false,
    })
    for (const date of [
      '2026-09-30T00:00:00Z',
      '2026-10-01T00:00:00Z',
      '2026-10-31T23:00:00Z',
      '2026-11-01T00:00:00Z',
    ])
      await transactionsRepo.create({
        ...base,
        account_id: account.id,
        title: date,
        amount_minor: 100,
        transaction_date: date,
      })

    const october = await transactionsRepo.listByDateRange('2026-10-01', '2026-11-01')
    expect(october.map((transaction) => transaction.transaction_date)).toEqual([
      '2026-10-31T23:00:00Z',
      '2026-10-01T00:00:00Z',
    ])
    expect(await transactionsRepo.hasByDateBefore('2026-10-01')).toBe(true)
    expect(await transactionsRepo.hasByDateBefore('2026-09-01')).toBe(false)
    expect([...(await transactionsRepo.monthlyExpenseTotals('2026-10-01', '2026-12-01'))]).toEqual(
      expect.arrayContaining([
        ['2026-10', 200],
        ['2026-11', 100],
      ]),
    )
    expect((await transactionsRepo.monthlyExpenseTotals('2026-10-01', '2026-12-01')).size).toBe(2)

    // A refund comes off its month.
    await transactionsRepo.create({
      ...base,
      account_id: account.id,
      title: 'Refund',
      transaction_type: 'refund',
      amount_minor: 30,
      transaction_date: '2026-10-05T10:00:00Z',
    })
    const totals = await transactionsRepo.monthlyExpenseTotals('2026-10-01', '2026-12-01')
    expect(totals.get('2026-10')).toBe(170)
  })

  it('requires an active account for transactions', async () => {
    await expect(
      transactionsRepo.create({
        ...base,
        title: 'Tea',
        amount_minor: 2000,
        transaction_date: '2026-10-01T00:00:00Z',
      }),
    ).rejects.toThrow('An active account is required')
  })

  it('requires a different destination account for transfers', async () => {
    const source = await accountsRepo.create({
      name: 'Checking',
      account_type: 'bank',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: false,
    })
    await expect(
      transactionsRepo.create({
        ...base,
        account_id: source.id,
        category_id: (
          await categoriesRepo.create({
            name: 'Self Transfer',
            icon: 'tag',
            color: null,
            transaction_type: 'transfer',
            is_system: true,
            is_hidden: false,
          })
        ).id,
        transaction_type: 'transfer',
        title: 'Move money',
        amount_minor: 2000,
        transaction_date: '2026-10-01T00:00:00Z',
      }),
    ).rejects.toThrow('Self Transfer requires both')
  })

  it('validates category type and directional transfer account requirements', async () => {
    const bank = await accountsRepo.create({
      name: 'Checking',
      account_type: 'bank',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: false,
    })
    const lentCategory = await categoriesRepo.create({
      name: 'Money Lent',
      icon: 'tag',
      color: null,
      transaction_type: 'transfer',
      is_system: true,
      is_hidden: false,
    })

    const transfer = await transactionsRepo.create({
      ...base,
      account_id: bank.id,
      transfer_to_account_id: null,
      category_id: lentCategory.id,
      transaction_type: 'transfer',
      title: 'Lend money',
      amount_minor: 1000,
      transaction_date: '2026-10-01T00:00:00Z',
    })
    expect(transfer.category_id).toBe(lentCategory.id)

    const borrowedCategory = await categoriesRepo.create({
      name: 'Money Borrow',
      icon: 'tag',
      color: null,
      transaction_type: 'transfer',
      is_system: true,
      is_hidden: false,
    })
    const borrowed = await transactionsRepo.create({
      ...base,
      account_id: null,
      transfer_to_account_id: bank.id,
      category_id: borrowedCategory.id,
      transaction_type: 'transfer',
      title: 'Borrow money',
      amount_minor: 1000,
      transaction_date: '2026-10-01T00:00:00Z',
    })
    expect(borrowed.account_id).toBeNull()
    expect(borrowed.transfer_to_account_id).toBe(bank.id)

    const incomeCategory = await categoriesRepo.create({
      name: 'Salary',
      icon: 'tag',
      color: null,
      transaction_type: 'income',
      is_system: true,
      is_hidden: false,
    })
    await expect(
      transactionsRepo.create({
        ...base,
        account_id: bank.id,
        category_id: incomeCategory.id,
        transaction_type: 'expense',
        title: 'Invalid category use',
        amount_minor: 1000,
        transaction_date: '2026-10-01T00:00:00Z',
      }),
    ).rejects.toThrow('category must match the transaction type')
  })

  it('allows Pocket Money transfers with either a from or to account', async () => {
    const account = await accountsRepo.create({
      name: 'Checking',
      account_type: 'bank',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: false,
    })
    const category = await categoriesRepo.create({
      name: 'Pocket Money',
      icon: 'tag',
      color: null,
      transaction_type: 'transfer',
      is_system: true,
      is_hidden: false,
    })

    const given = await transactionsRepo.create({
      ...base,
      account_id: account.id,
      category_id: category.id,
      transaction_type: 'transfer',
      title: 'Pocket money given',
      amount_minor: 1000,
      transaction_date: '2026-10-01T00:00:00Z',
    })
    const received = await transactionsRepo.create({
      ...base,
      account_id: null,
      transfer_to_account_id: account.id,
      category_id: category.id,
      transaction_type: 'transfer',
      title: 'Pocket money received',
      amount_minor: 500,
      transaction_date: '2026-10-02T00:00:00Z',
    })

    expect(given.account_id).toBe(account.id)
    expect(given.transfer_to_account_id).toBeNull()
    expect(received.account_id).toBeNull()
    expect(received.transfer_to_account_id).toBe(account.id)
  })
})

describe('local database cleanup', () => {
  it('clears every local data table', async () => {
    const timestamp = '2026-10-23T00:00:00.000Z'
    await db.accounts.add({
      id: 'account',
      name: 'Everyday',
      account_type: 'bank',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: true,
      version: 1,
      sync_state: 'synced',
      status: 'active',
      created_at: timestamp,
      updated_at: timestamp,
    })
    await db.categories.add({
      id: 'category',
      name: 'Food',
      icon: 'food',
      color: null,
      transaction_type: 'expense',
      is_system: true,
      is_hidden: false,
      version: 1,
      sync_state: 'synced',
      status: 'active',
      created_at: timestamp,
      updated_at: timestamp,
    })
    await db.merchants.add({
      id: 'merchant',
      name: 'Cafe',
      normalized_name: 'cafe',
      version: 1,
      sync_state: 'synced',
      status: 'active',
      created_at: timestamp,
      updated_at: timestamp,
    })
    await db.transactions.add({
      id: 'transaction',
      ...base,
      account_id: 'account',
      title: 'Tea',
      amount_minor: 100,
      transaction_date: timestamp,
      version: 1,
      sync_state: 'synced',
      status: 'active',
      created_at: timestamp,
      updated_at: timestamp,
    })
    await db.budgets.add({
      id: 'budget',
      group_id: null,
      category_id: 'category',
      name: 'Food',
      amount_minor: 10000,
      currency: 'INR',
      period: 'monthly',
      period_start: '2026-10-01',
      period_end: null,
      alert_threshold_percent: 80,
      is_active: true,
      version: 1,
      sync_state: 'synced',
      status: 'active',
      created_at: timestamp,
      updated_at: timestamp,
    })

    await clearLocalDatabase()

    expect(await Promise.all(db.tables.map((table) => table.count()))).toEqual([
      ...db.tables.map(() => 0),
    ])
  })
})

it('migrates saved transaction descriptions to titles', async () => {
  const name = `legacy-${crypto.randomUUID()}`
  const legacy = new Dexie(name)
  legacy.version(1).stores({
    accounts: 'id, status, sync_state',
    categories: 'id, transaction_type, status, sync_state',
    transactions:
      'id, transaction_date, context, group_id, category_id, status, sync_state, [status+transaction_date]',
    budgets: 'id, category_id, status, sync_state',
  })
  await legacy.open()
  await legacy.table('transactions').add({
    id: 'legacy-transaction',
    description: 'Old transaction',
    transaction_date: '2026-10-01T00:00:00Z',
  })
  legacy.close()

  const upgraded = new AppDB(name)
  await upgraded.open()
  const transaction = await upgraded.transactions.get('legacy-transaction')
  expect(transaction?.title).toBe('Old transaction')
  expect(transaction?.long_description).toBeNull()
  expect('description' in (transaction ?? {})).toBe(false)
  upgraded.close()
  await Dexie.delete(name)
})

it('deduplicates existing merchant suggestions during the database upgrade', async () => {
  const name = `legacy-merchants-${crypto.randomUUID()}`
  const legacy = new Dexie(name)
  legacy.version(2).stores({
    accounts: 'id, status, sync_state',
    categories: 'id, transaction_type, status, sync_state',
    merchants: 'id, name, status, sync_state',
    transactions:
      'id, transaction_date, context, group_id, category_id, status, sync_state, [status+transaction_date]',
    budgets: 'id, category_id, status, sync_state',
  })
  await legacy.open()
  await legacy.table('merchants').bulkAdd([
    { id: 'merchant-1', name: 'Amazon', version: 1, status: 'active' },
    { id: 'merchant-2', name: ' amazon ', version: 1, status: 'active' },
  ])
  legacy.close()

  const upgraded = new AppDB(name)
  await upgraded.open()
  const merchants = await upgraded.merchants.toArray()
  expect(merchants).toHaveLength(1)
  expect(merchants[0].name).toBe('Amazon')
  expect(merchants[0].normalized_name).toBe('amazon')
  upgraded.close()
  await Dexie.delete(name)
})

describe('seed and money', () => {
  it('seeds once', async () => {
    await seedIfEmpty()
    await seedIfEmpty()
    expect(await db.categories.count()).toBe(32)
    expect(
      (await categoriesRepo.list()).filter((category) => category.transaction_type === 'expense'),
    ).toHaveLength(15)
    expect(
      (await categoriesRepo.list()).filter((category) => category.transaction_type === 'income'),
    ).toHaveLength(9)
    expect(
      (await categoriesRepo.list()).filter((category) => category.transaction_type === 'transfer'),
    ).toHaveLength(8)
    expect((await categoriesRepo.list()).some((category) => category.name === 'Pocket Money')).toBe(
      true,
    )
    expect(await db.accounts.count()).toBe(0)
  })

  it('migrates old default expense names in place and keeps their references', async () => {
    const legacy = await categoriesRepo.create({
      name: 'Food',
      icon: 'food',
      color: null,
      transaction_type: 'expense',
      is_system: true,
      is_hidden: false,
    })
    await seedIfEmpty()

    expect((await categoriesRepo.get(legacy.id))?.name).toBe('Food & Dining')
    expect((await categoriesRepo.list()).filter((category) => category.is_system)).toHaveLength(32)
    expect(DEFAULT_CATEGORIES.expense).toContain('Food & Dining')
  })

  it('removes the unused legacy seeded default account', async () => {
    const account = await accountsRepo.create({
      name: 'Cash',
      account_type: 'cash',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: true,
    })

    await seedIfEmpty()

    expect(await accountsRepo.get(account.id)).toBeUndefined()
  })

  it('preserves a legacy seeded account that has transactions', async () => {
    const account = await accountsRepo.create({
      name: 'Cash',
      account_type: 'cash',
      currency: 'INR',
      opening_balance: 0,
      credit_limit: null,
      is_default: true,
    })
    await transactionsRepo.create({
      ...base,
      account_id: account.id,
      title: 'Tea',
      amount_minor: 2000,
      transaction_date: '2026-10-01T00:00:00Z',
    })

    await seedIfEmpty()

    expect(await accountsRepo.get(account.id)).toBeDefined()
  })

  it('handles two-decimal money input and stores paise as integers', () => {
    expect(normalizeMoneyInput('12.3')).toBe('12.3')
    expect(normalizeMoneyInput('12.345')).toBe('12.34')
    expect(normalizeMoneyInput('12.3.4')).toBe('12.34')
    expect(toMinor('12.34')).toBe(1234)
    expect(toMinor('abc')).toBe(0)
    expect(formatMinor(123456)).toContain('1,234.56')
  })
})
