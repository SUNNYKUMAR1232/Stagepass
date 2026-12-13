import { ChevronLeft, ChevronRight } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, bookingView, eventView } from '../../api'
import { defaults, readSearch, searchParams, type Filters } from './search'

type Page<T> = { items: T[]; nextCursor: string | null; total?: number }
function usePage<T, View>(id: string | undefined, path: string, filters: string, convert: (row: T) => View) {
  const scope = JSON.stringify([id, path, filters])
  const [position, setPosition] = useState({ scope, cursors: [] as string[] })
  const cursors = position.scope === scope ? position.cursors : []
  const params = new URLSearchParams(filters)
  params.set('limit', '12')
  if (cursors.length) params.set('cursor', cursors[cursors.length - 1])
  const key = path + '?' + params
  const result = useQuery({
    queryKey: ['data', id, key],
    enabled: !!id,
    refetchInterval: 60000,
    queryFn: async () => {
      const page: Page<T> = await api(key)
      return { ...page, items: page.items.map(convert) }
    }
  })
  const next = result.data?.nextCursor
  return {
    ...result,
    items: result.data?.items ?? [],
    pager: {
      page: cursors.length + 1,
      previous: cursors.length ? () => setPosition({ scope, cursors: cursors.slice(0, -1) }) : null,
      next: next ? () => setPosition({ scope, cursors: [...cursors, next] }) : null,
      reset: () => setPosition({ scope, cursors: [] })
    }
  }
}

export function Pager({ label, pager }: { label: string; pager: ReturnType<typeof usePage>['pager'] }) {
  if (!pager.previous && !pager.next) return null
  const pageButton =
    'grid size-10 place-items-center rounded-full transition-colors enabled:cursor-pointer enabled:hover:bg-zinc-100 dark:enabled:hover:bg-white/10 disabled:opacity-30 focus-visible:outline-2'
  return (
    <nav aria-label={label + ' pages'} className="flex justify-center py-5">
      <div className="inline-flex items-center rounded-full border border-zinc-300 bg-white p-1 shadow-sm dark:border-white/15 dark:bg-zinc-900">
        <button
          type="button"
          aria-label={`Previous ${label}`}
          disabled={!pager.previous}
          onClick={pager.previous ?? undefined}
          className={pageButton}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <span aria-live="polite" className="px-4 text-sm font-medium tabular-nums">
          Page {pager.page}
        </span>
        <button
          type="button"
          aria-label={`Next ${label}`}
          disabled={!pager.next}
          onClick={pager.next ?? undefined}
          className={pageButton}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}

export function useCatalog(id: string | undefined, admin: boolean) {
  const [filters, change] = useState(() => readSearch(new URLSearchParams(location.search)))
  const [showPastEvents, setShowPastEvents] = useState(
    () => new URLSearchParams(location.search).get('past') === '1'
  )
  const [bookingFilter, setBookingFilter] = useState('all')
  const [search, setSearch] = useState(filters.query)
  useEffect(() => {
    const timer = setTimeout(() => setSearch(filters.query), 220)
    return () => clearTimeout(timer)
  }, [filters.query])
  useEffect(() => {
    const url = new URL(location.href)
    url.search = searchParams(filters, showPastEvents, false).toString()
    history.replaceState(null, '', url)
  }, [filters, showPastEvents])
  const bounds = useQuery({
    queryKey: ['data', id, 'bounds'],
    enabled: !!id,
    queryFn: () => api('events/bounds')
  })
  const maxAvailablePrice = Math.max(400, (bounds.data?.maxPriceMinor ?? 0) / 100, filters.maxPrice ?? 0)
  function setFilters(next: Filters) {
    change({ ...next, maxPrice: next.maxPrice === maxAvailablePrice ? null : next.maxPrice })
  }
  const params = searchParams({ ...filters, query: search }, showPastEvents, true)
  const catalog = usePage(id, 'events/search', params.toString(), eventView)
  const inventory = usePage(admin ? id : undefined, 'events', '', eventView)
  const wallet = usePage(
    id,
    'bookings/me',
    bookingFilter === 'all' ? '' : 'status=' + bookingFilter.toUpperCase(),
    bookingView
  )
  return {
    searching: filters.query !== search || catalog.isLoading,
    catalog,
    inventory,
    wallet,
    bookingFilter,
    setBookingFilter,
    filters,
    setFilters,
    resetFilters: () => change(defaults),
    showPastEvents,
    setShowPastEvents,
    maxAvailablePrice,
    effectiveFilters: { ...filters, maxPrice: filters.maxPrice ?? maxAvailablePrice }
  }
}
