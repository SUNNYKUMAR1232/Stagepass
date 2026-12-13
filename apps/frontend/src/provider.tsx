import React, { useState, useEffect, useRef, useCallback, createContext, useContext } from 'react'
import { useQuery } from '@tanstack/react-query'
import { client, requestError, api, restore, signIn, signOut } from './api'
import { useCatalog } from './features/events/useCatalog'
import { type ShowForm, validateTicketBooking, validateEventForm } from './domain'

type Intent = {
  id: string
  name: string
  userId: string
  key: string
  body: { ticketCount: number; expectedUnitPriceMinor: number }
}
type Toast = { id: string; title: string; description: string; variant: string }
export type Outcome =
  { ok: true } | { ok: false; error: string; details?: ReturnType<typeof requestError>['details'] }
const EventBookingContext = createContext<ReturnType<typeof useStagepass> | null>(null)
export function useStagepassContext() {
  const value = useContext(EventBookingContext)
  if (!value) throw new Error('Missing EventBookingProvider')
  return value
}

function useStagepass() {
  const session = useQuery({ queryKey: ['session'], queryFn: restore, staleTime: Infinity })
  const currentUser = session.data
  const query = <T,>(name: string, fn: () => Promise<T>, enabled = true) => ({
    queryKey: ['data', currentUser?.id, name],
    queryFn: fn,
    enabled: !!currentUser && enabled,
    refetchInterval: 60000
  })
  const pages = useCatalog(currentUser?.id, currentUser?.role === 'admin')
  const { catalog, wallet } = pages
  const summary = useQuery<{
    totalEvents: number
    availableSeats: number
    grossMinor: string
    confirmedBookings: number
    daily: { day: string; grossMinor: string; bookings: number; tickets: number; cancelled: number }[]
    topEvents: { name: string; code: string; grossMinor: string }[]
  }>(query('summary', () => api('bookings/summary'), currentUser?.role === 'admin'))
  const events = catalog.items
  const bookings = wallet.items
  const locked = useRef(false)
  const [busy, setBusy] = useState(false)
  const storageKey = currentUser && 'stagepass.booking.' + currentUser.id
  const [unresolved, setUnresolved] = useState<Intent | null>(null)
  useEffect(() => {
    try {
      setUnresolved(storageKey ? JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') : null)
    } catch {
      setUnresolved(null)
    }
  }, [storageKey])
  const pending = unresolved?.userId === currentUser?.id ? unresolved : null
  const [toasts, setToasts] = useState<Toast[]>([])

  const pushToast = useCallback((title: string, description = '', variant = 'default') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4200)
  }, [])

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  async function run(action: () => Promise<unknown>, message: string, refresh = true): Promise<Outcome> {
    if (locked.current) return { ok: false, error: 'Please wait for the previous request.' }
    locked.current = true
    setBusy(true)
    try {
      await action()
      if (refresh) await client.invalidateQueries({ queryKey: ['data'] })
      pushToast(message, '', 'success')
      return { ok: true }
    } catch (cause) {
      const error = requestError(cause)
      if (error.status === 409) client.invalidateQueries({ queryKey: ['data'] })
      pushToast('Request failed', error.message, 'error')
      return { ok: false, error: error.message, details: error.details }
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  const login = (email: string, password: string) => run(() => signIn(email, password), 'Signed in', false)
  const register = (name: string, email: string, password: string) =>
    run(() => signIn(email, password, name), 'Account created', false)
  const logout = () => run(signOut, 'Signed out', false)

  async function save(form: ShowForm, id?: string, version?: number): Promise<Outcome> {
    const check = validateEventForm(form, pages.inventory.items, id)
    if (!check.valid) return { ok: false, error: check.error }
    if (new Date(form.dateTime) <= new Date()) return { ok: false, error: 'Choose a future start time.' }
    const { name, venue, category, eventCode } = form
    const data = {
      name,
      venue,
      category,
      startsAt: new Date(form.dateTime).toISOString(),
      ticketPriceMinor: Math.round(Number(form.ticketPrice) * 100),
      imageUrl: form.imageUrl || undefined
    }
    return id
      ? run(() => api('events/' + id, 'PUT', { ...data, version }), 'Event updated')
      : run(
          () => api('events', 'POST', { ...data, eventCode, totalSeats: Number(form.seatsAvailable) }),
          'Event published'
        )
  }

  function submitBooking(intent: Intent | null) {
    return run(async () => {
      if (!intent || !storageKey || intent.userId !== currentUser?.id)
        throw new Error('Booking session expired.')
      sessionStorage.setItem(storageKey, JSON.stringify(intent))
      try {
        const receipt = await api('events/' + intent.id + '/book', 'POST', intent.body, {
          'Idempotency-Key': intent.key
        })
        if (!receipt?.id) throw new Error('Booking status unknown. Retry the original booking.')
      } catch (error) {
        if (![400, 404, 409].includes(requestError(error).status)) {
          setUnresolved(intent)
          throw error
        }
        sessionStorage.removeItem(storageKey)
        setUnresolved(null)
        throw error
      }
      sessionStorage.removeItem(storageKey)
      setUnresolved(null)
    }, 'Booking confirmed')
  }

  async function bookTickets(
    id: string,
    ticketCount: number,
    expectedUnitPriceMinor: number
  ): Promise<Outcome> {
    if (!currentUser) return { ok: false, error: 'Sign in to book.' }
    const event = events.find((e) => e.id === id)
    if (pending) return { ok: false, error: 'Close this window and resolve your previous booking first.' }
    const check = validateTicketBooking(event, ticketCount)
    if (!check.valid) return { ok: false, error: check.error }
    if (!event) return { ok: false, error: 'Event not found.' }
    return submitBooking({
      id,
      name: event.name,
      userId: currentUser.id,
      key: crypto.randomUUID(),
      body: { ticketCount: Number(ticketCount), expectedUnitPriceMinor }
    })
  }

  const value = {
    currentUser,
    login,
    register,
    logout,
    busy,
    events,
    bookings,
    bookTickets,
    pending,
    retryBooking: () => submitBooking(pending),
    createEvent: (form: ShowForm) => save(form),
    updateEvent: (id: string, form: ShowForm, version: number) => save(form, id, version),
    deleteEvent: (id: string) =>
      window.confirm('Archive this event? Existing passes will remain in booking history.') &&
      run(() => api('events/' + id, 'DELETE'), 'Event archived'),
    addSeats: (id: string, seats: number) =>
      run(() => api('events/' + id + '/add-seats', 'POST', { seats: Number(seats) }), 'Seats added'),
    cancelBooking: (id: string) =>
      window.confirm('Cancel this pass and return its seats?') &&
      run(() => api('bookings/' + id + '/cancel', 'POST'), 'Booking cancelled'),
    pages,
    summary: summary.data,
    loading: session.isLoading,
    failure:
      session.error ||
      (!catalog.isFetchNextPageError && catalog.error) ||
      wallet.error ||
      pages.inventory.error ||
      summary.error,
    toasts,
    pushToast,
    dismissToast
  }

  return value
}

export function EventBookingProvider({ children }: React.PropsWithChildren) {
  const value = useStagepass()
  return <EventBookingContext.Provider value={value}>{children}</EventBookingContext.Provider>
}

export function useAuth() {
  const ctx = useStagepassContext()
  return {
    currentUser: ctx.currentUser,
    login: ctx.login,
    register: ctx.register,
    logout: ctx.logout
  }
}

export function useEvents() {
  const ctx = useStagepassContext()
  return {
    events: ctx.events,
    createEvent: ctx.createEvent,
    updateEvent: ctx.updateEvent,
    deleteEvent: ctx.deleteEvent,
    addSeats: ctx.addSeats
  }
}

export function useBookings() {
  const ctx = useStagepassContext()
  return {
    bookings: ctx.bookings,
    bookTickets: ctx.bookTickets,
    cancelBooking: ctx.cancelBooking
  }
}

export function useToast() {
  const ctx = useStagepassContext()
  return {
    toasts: ctx.toasts,
    pushToast: ctx.pushToast,
    dismissToast: ctx.dismissToast
  }
}
