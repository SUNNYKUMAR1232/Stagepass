export type Filters = {
  query: string
  category: string
  dateFrom: string
  dateTo: string
  maxPrice: number | null
}
export const defaults: Filters = { query: '', category: 'all', dateFrom: '', dateTo: '', maxPrice: null }

export function readSearch(params: URLSearchParams): Filters {
  const price = params.get('maxPrice')
  const date = (key: string) => {
    const value = params.get(key) || ''
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? value : ''
  }
  return {
    query: (params.get('q') || '').slice(0, 200),
    category: params.get('category') || 'all',
    dateFrom: date('from'),
    dateTo: date('to'),
    maxPrice: price && +price >= 0 && +price <= 21474836.47 ? +price : null
  }
}

export function searchParams(filters: Filters, past: boolean, forApi: boolean) {
  const params = new URLSearchParams()
  if (filters.query.trim()) params.set('q', filters.query.trim())
  if (filters.category !== 'all') params.set('category', filters.category)
  if (filters.maxPrice !== null) {
    if (forApi) params.set('maxPriceMinor', String(Math.round(filters.maxPrice * 100)))
    else params.set('maxPrice', String(filters.maxPrice))
  }
  for (const [key, value] of [
    ['from', filters.dateFrom],
    ['to', filters.dateTo]
  ]) {
    if (!value) continue
    const midnight = new Date(value + 'T00:00:00')
    if (key === 'to') midnight.setDate(midnight.getDate() + 1)
    params.set(key, forApi ? midnight.toISOString() : value)
  }
  if (forApi && !past) params.set('upcoming', 'true')
  if (!forApi && past) params.set('past', '1')
  return params
}
