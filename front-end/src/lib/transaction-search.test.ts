import { describe, expect, it } from 'vitest'
import { matchesSearch } from './transaction-search'

const rent = { title: 'Flat 4B rent', merchant: 'Green Homes', amount_minor: 2_200_050 }

describe('matchesSearch', () => {
  it.each(['RENT', ' rent ', 'green', '4b', '22000', '22,000', '₹22,000.50', '220', '22000.'])(
    'finds it by %s',
    (query) => expect(matchesSearch(rent, query)).toBe(true),
  )
  it.each(['rents', '2000', '22001', '.5'])('does not find it by %s', (query) =>
    expect(matchesSearch(rent, query)).toBe(false),
  )
  it('copes with no merchant', () =>
    expect(matchesSearch({ ...rent, merchant: null }, 'green')).toBe(false))
})
