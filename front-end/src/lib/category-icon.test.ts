import { ArrowLeftRight, House, Plane, Tag, Utensils } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { categoryColor, categoryIcon, OTHER_COLOR } from './category-icon'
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

describe('categoryColor', () => {
  it('gives every default expense category but Miscellaneous a colour of its own', () => {
    const colors = DEFAULT_CATEGORIES.expense.map((name) => categoryColor(name))
    expect(new Set(colors).size).toBe(colors.length)
    expect(categoryColor('Miscellaneous')).toBe(OTHER_COLOR)
  })

  it('shows money in and money moved by kind, not by category', () => {
    expect(categoryColor('Rental Income', 'income')).toBe('var(--positive)')
    expect(categoryColor('Savings & Investments', 'transfer')).toBe('var(--money-moved)')
  })
})
