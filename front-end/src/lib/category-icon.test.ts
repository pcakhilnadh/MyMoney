import { ArrowLeftRight, House, Plane, Tag, Utensils } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { categoryIcon } from './category-icon'
import { DEFAULT_CATEGORIES } from './money'

describe('categoryIcon', () => {
  it('knows the usual categories by name', () => {
    expect(categoryIcon('Food & Dining', 'expense')).toBe(Utensils)
    expect(categoryIcon('Travel & Trips', 'expense')).toBe(Plane)
    expect(categoryIcon('Rental Income', 'income')).toBe(House)
  })

  it('gives every default expense category but Miscellaneous an icon of its own kind', () => {
    const plain = DEFAULT_CATEGORIES.expense.filter((name) => categoryIcon(name, 'expense') === Tag)
    expect(plain).toEqual(['Miscellaneous'])
  })

  it('falls back to a tag, and shows every transfer as one', () => {
    expect(categoryIcon(undefined, 'expense')).toBe(Tag)
    expect(categoryIcon('Food & Dining', 'transfer')).toBe(ArrowLeftRight)
  })
})
