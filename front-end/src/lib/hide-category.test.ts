import { describe, expect, it } from 'vitest'
import type { Category } from '@/db/types'
import { categoryNameError } from './hide-category'

const cat = (id: string, name: string, extra: Partial<Category> = {}): Category =>
  ({
    id,
    name,
    icon: 'tag',
    color: null,
    transaction_type: 'expense',
    is_system: false,
    is_hidden: false,
    status: 'active',
    ...extra,
  }) as Category

describe('categoryNameError', () => {
  const travel = cat('t', 'Travel')
  const all = [
    travel,
    cat('s', 'Shopping'),
    cat('i', 'Bonus', { transaction_type: 'income' }),
    cat('d', 'Old', { status: 'deleted' }),
  ]

  it('needs a name', () => {
    expect(categoryNameError('  ', travel, all)).toBe('Enter a name.')
  })

  it('rejects another category of the same type, ignoring case', () => {
    expect(categoryNameError(' shopping ', travel, all)).toMatch(/already exists/)
  })

  it('allows its own name, other types, and deleted names', () => {
    expect(categoryNameError('TRAVEL', travel, all)).toBeNull()
    expect(categoryNameError('Bonus', travel, all)).toBeNull()
    expect(categoryNameError('Old', travel, all)).toBeNull()
  })
})
