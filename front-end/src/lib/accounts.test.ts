import { describe, expect, it } from 'vitest'
import type { Account, DuePayment, Transaction } from '@/db/types'
import { accountFlows, dueAlerts, interestPaid, nextDueDate, summarizeAccount } from './accounts'

const acc = (o: Partial<Account>) =>
  ({ id: 'a', account_type: 'bank', opening_balance: 0, credit_limit: null, ...o }) as Account
const tx = (amount: number, type = 'expense', account: string | null = 'a') =>
  ({
    account_id: account,
    amount_minor: amount,
    transaction_type: type,
    status: 'active',
  }) as Transaction

describe('payment due dates', () => {
  const card = acc({
    id: 'card',
    account_type: 'credit_card',
    status: 'active',
    payment_due_day: 10,
    opening_balance: 5000,
  })

  it('picks the next due date and clamps to short months', () => {
    expect(nextDueDate(10, new Date(2026, 9, 24))).toEqual(new Date(2026, 10, 10))
    expect(nextDueDate(10, new Date(2026, 9, 10))).toEqual(new Date(2026, 9, 10))
    expect(nextDueDate(31, new Date(2026, 1, 5))).toEqual(new Date(2026, 1, 28))
  })

  it('alerts only within a week of the due date and until paid', () => {
    expect(dueAlerts([card], [], [], new Date(2026, 9, 2))).toHaveLength(0)
    const [alert] = dueAlerts([card], [], [], new Date(2026, 9, 3))
    expect(alert).toMatchObject({ dueDate: '2026-10-10', daysLeft: 7, amount: 5000 })
    const paid = {
      account_id: 'card',
      due_date: '2026-10-10',
      status: 'active',
    } as DuePayment
    expect(dueAlerts([card], [paid], [], new Date(2026, 9, 3))).toHaveLength(0)
  })

  it('sums interest paid per account', () => {
    const p = (account_id: string, interest_minor: number) =>
      ({ account_id, interest_minor, status: 'active' }) as DuePayment
    expect(interestPaid('loan', [p('loan', 300), p('loan', 200), p('other', 900)])).toBe(500)
  })
})

describe('summarizeAccount', () => {
  it('starts from the opening balance', () => {
    const s = summarizeAccount(acc({ opening_balance: 10000 }), [
      tx(2500),
      tx(500, 'income'),
      tx(999, 'expense', 'other'),
    ])
    expect(s).toEqual({ balance: 8000, available: null })
  })
  it('tracks credit card usage against the limit', () => {
    const card = acc({ account_type: 'credit_card', credit_limit: 100000, opening_balance: 20000 })
    expect(summarizeAccount(card, [tx(30000), tx(5000, 'refund')])).toEqual({
      balance: 45000,
      available: 55000,
    })
  })
  it('handles a card with no limit set', () => {
    expect(summarizeAccount(acc({ account_type: 'credit_card' }), [tx(100)]).available).toBeNull()
  })
  it('moves a transfer between accounts without changing total funds', () => {
    const checking = acc({ id: 'checking', opening_balance: 5000 })
    const savings = acc({ id: 'savings', opening_balance: 2000 })
    const transfer = {
      ...tx(1200, 'transfer', 'checking'),
      transfer_to_account_id: 'savings',
    } as Transaction

    expect(summarizeAccount(checking, [transfer]).balance).toBe(3800)
    expect(summarizeAccount(savings, [transfer]).balance).toBe(3200)
  })

  it('applies one-sided transfers only to the user account selected', () => {
    const checking = acc({ id: 'checking', opening_balance: 5000 })
    const lentAccount = acc({ id: 'lent', account_type: 'asset', opening_balance: 0 })
    const lent = {
      ...tx(1200, 'transfer', 'checking'),
      transfer_to_account_id: null,
    } as Transaction
    const borrowed = {
      ...tx(800, 'transfer', null),
      transfer_to_account_id: 'checking',
    } as Transaction

    expect(summarizeAccount(checking, [lent, borrowed]).balance).toBe(4600)
    expect(summarizeAccount(lentAccount, [lent, borrowed]).balance).toBe(0)
  })

  it('tracks borrowed balances as liabilities and reduces them on repayment', () => {
    const loan = acc({ id: 'loan', account_type: 'loan', opening_balance: 10000 })
    const received = {
      ...tx(5000, 'transfer', 'loan'),
      transfer_to_account_id: 'checking',
    } as Transaction
    const repayment = {
      ...tx(2000, 'transfer', 'checking'),
      transfer_to_account_id: 'loan',
    } as Transaction

    expect(summarizeAccount(loan, [received, repayment]).balance).toBe(13000)
  })

  it('tracks liability accounts and legacy loan accounts as amounts owed', () => {
    const received = {
      ...tx(5000, 'transfer', 'liability'),
      transfer_to_account_id: 'checking',
    } as Transaction
    const liability = acc({ id: 'liability', account_type: 'liability' })
    const legacyLoan = acc({ id: 'legacy-loan', account_type: 'loan_payable' })
    const legacyReceived = {
      ...tx(5000, 'transfer', 'legacy-loan'),
      transfer_to_account_id: 'checking',
    } as Transaction

    expect(summarizeAccount(liability, [received]).balance).toBe(5000)
    expect(summarizeAccount(legacyLoan, [legacyReceived]).balance).toBe(5000)
  })

  it('tracks money lent as a receivable and reduces it on repayment', () => {
    const lent = acc({ id: 'lent', account_type: 'asset', opening_balance: 0 })
    const loan = {
      ...tx(5000, 'transfer', 'checking'),
      transfer_to_account_id: 'lent',
    } as Transaction
    const repayment = {
      ...tx(2000, 'transfer', 'lent'),
      transfer_to_account_id: 'checking',
    } as Transaction

    expect(summarizeAccount(lent, [loan, repayment]).balance).toBe(3000)
  })

  it('keeps legacy money-lent accounts as receivables', () => {
    const legacyAsset = acc({ id: 'legacy-asset', account_type: 'money_lent' })
    const lent = {
      ...tx(5000, 'transfer', 'checking'),
      transfer_to_account_id: 'legacy-asset',
    } as Transaction

    expect(summarizeAccount(legacyAsset, [lent]).balance).toBe(5000)
  })
})

describe('accountFlows', () => {
  const on = (date: string, t: Partial<Transaction>) =>
    ({ status: 'active', transaction_date: `${date}T09:00:00Z`, ...t }) as Transaction
  const txs = [
    on('2026-12-02', { account_id: 'a', transaction_type: 'expense', amount_minor: 500 }),
    on('2026-12-03', { account_id: 'a', transaction_type: 'income', amount_minor: 2000 }),
    on('2026-12-04', { account_id: 'a', transaction_type: 'refund', amount_minor: 100 }),
    on('2026-12-05', {
      account_id: 'a',
      transfer_to_account_id: 'b',
      transaction_type: 'transfer',
      amount_minor: 300,
    }),
    on('2026-12-06', {
      account_id: 'b',
      transfer_to_account_id: 'a',
      transaction_type: 'transfer',
      amount_minor: 50,
    }),
    on('2026-11-30', { account_id: 'a', transaction_type: 'expense', amount_minor: 999 }),
    on('2026-12-07', { account_id: 'b', transaction_type: 'expense', amount_minor: 777 }),
    on('2026-12-08', {
      account_id: 'a',
      transaction_type: 'expense',
      amount_minor: 1,
      status: 'deleted',
    }),
  ]

  it('counts money in and out of the account in the month, transfers by direction', () => {
    expect(accountFlows('a', txs, '2026-12')).toEqual({ in: 2150, out: 800 })
    expect(accountFlows('a', txs, '2026-11')).toEqual({ in: 0, out: 999 })
  })
})
