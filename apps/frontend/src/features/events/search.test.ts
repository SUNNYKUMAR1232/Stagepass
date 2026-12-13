import { expect, test } from 'vitest'
import { defaults, searchParams, readSearch } from './search'

test('round trips free events and special characters through the browser URL', () => {
  const filters = { ...defaults, query: 'R&B + Jazz', maxPrice: 0, category: 'concert' }
  expect(readSearch(searchParams(filters, true, false))).toEqual(filters)
  expect(searchParams(filters, false, true).get('maxPriceMinor')).toBe('0')
})

test('uses local calendar boundaries and whole minor units', () => {
  const params = searchParams(
    { ...defaults, dateFrom: '2027-03-14', dateTo: '2027-03-14', maxPrice: 9.99 },
    false,
    true
  )
  expect(params.get('from')).toBe(new Date(2027, 2, 14).toISOString())
  expect(params.get('to')).toBe(new Date(2027, 2, 15).toISOString())
  expect(params.get('maxPriceMinor')).toBe('999')
  expect(params.get('upcoming')).toBe('true')
})
