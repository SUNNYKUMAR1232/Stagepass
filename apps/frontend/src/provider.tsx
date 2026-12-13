import React, { useState, useEffect, useRef, useCallback, createContext, useContext } from 'react'
import { useQuery } from '@tanstack/react-query'
import { client, api, restore, signIn, signOut } from './api'
import { useCatalog } from './features/events/useCatalog'
import { validateTicketBooking, validateEventForm } from './domain'

export const EventBookingContext = createContext<ReturnType<typeof useStagepass>>(null)

function useStagepass() {
  const session = useQuery({ queryKey: ['session'], queryFn: restore, staleTime: Infinity })
  const currentUser = session.data
  const query = (name, fn, enabled = true) => ({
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
  }>(query('summary', () => api('bookings/summary'), currentUser?.role === 'admin'))
  const events = catalog.items
  const bookings = wallet.items
  const locked = useRef(false)
  const [busy, setBusy] = useState(false)
  const storageKey = currentUser && 'stagepass.booking.' + currentUser.id
  const [unresolved, setUnresolved] = useState(null)
  useEffect(() => {
    try {
      setUnresolved(storageKey ? JSON.parse(sessionStorage.getItem(storageKey)) : null)
    } catch {
      setUnresolved(null)
    }
  }, [storageKey])
  const pending = unresolved?.userId === currentUser?.id ? unresolved : null
  const [toasts, setToasts] = useState([])

  const pushToast = useCallback((title, description = '', variant = 'default') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4200)
  }, [])

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  async function run(action, message, refresh = true) {
    if (locked.current) return { ok: false, error: 'Please wait for the previous request.' }
    locked.current = true
    setBusy(true)
    try {
      await action()
      if (refresh) await client.invalidateQueries({ queryKey: ['data'] })
      pushToast(message, '', 'success')
      return { ok: true }
    } catch (error) {
      if (error.status === 409) client.invalidateQueries({ queryKey: ['data'] })
      pushToast('Request failed', error.message, 'error')
      return { ok: false, error: error.message, details: error.details }
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  const login = (email, password) => run(() => signIn(email, password), 'Signed in', false)
  const register = (name, email, password) =>
    run(() => signIn(email, password, name), 'Account created', false)
  const logout = () => run(signOut, 'Signed out', false)

  function save(form, id?: string, version?: number) {
    const check = validateEventForm(form, pages.inventory.items, id)
    if (!check.valid) return { ok: false, error: check.error }
    if (new Date(form.dateTime) <= new Date()) return { ok: false, error: 'Choose a future start time.' }
    const { name, venue, category, eventCode } = form
    const data = {
      name,
      venue,
      category,
      startsAt: new Date(form.dateTime).toISOString(),
      ticketPriceMinor: Math.round(Number(form.ticketPrice) * 100)
    }
    return id
      ? run(() => api('events/' + id, 'PUT', { ...data, version }), 'Event updated')
      : run(
          () => api('events', 'POST', { ...data, eventCode, totalSeats: Number(form.seatsAvailable) }),
          'Event published'
        )
  }

  function submitBooking(intent) {
    return run(async () => {
      sessionStorage.setItem(storageKey, JSON.stringify(intent))
      try {
        const receipt = await api('events/' + intent.id + '/book', 'POST', intent.body, {
          'Idempotency-Key': intent.key
        })
        if (!receipt?.id) throw new Error('Booking status unknown. Retry the original booking.')
      } catch (error) {
        if (![400, 404, 409].includes(error.status)) {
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

  function bookTickets(id, ticketCount, expectedUnitPriceMinor) {
    const event = events.find((e) => e.id === id)
    if (pending) return { ok: false, error: 'Close this window and resolve your previous booking first.' }
    const check = validateTicketBooking(event, ticketCount)
    if (!check.valid) return { ok: false, error: check.error }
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
    createEvent: (form) => save(form),
    updateEvent: (id: string, form, version: number) => save(form, id, version),
    deleteEvent: (id) =>
      window.confirm('Archive this event? Existing passes will remain in booking history.') &&
      run(() => api('events/' + id, 'DELETE'), 'Event archived'),
    addSeats: (id, seats) =>
      run(() => api('events/' + id + '/add-seats', 'POST', { seats: Number(seats) }), 'Seats added'),
    cancelBooking: (id) =>
      window.confirm('Cancel this pass and return its seats?') &&
      run(() => api('bookings/' + id + '/cancel', 'POST'), 'Booking cancelled'),
    pages,
    summary: summary.data,
    loading: session.isLoading,
    failure: session.error || catalog.error || wallet.error || pages.inventory.error || summary.error,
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
  const ctx = useContext(EventBookingContext)
  return {
    currentUser: ctx.currentUser,
    login: ctx.login,
    register: ctx.register,
    logout: ctx.logout
  }
}

export function useEvents() {
  const ctx = useContext(EventBookingContext)
  return {
    events: ctx.events,
    createEvent: ctx.createEvent,
    updateEvent: ctx.updateEvent,
    deleteEvent: ctx.deleteEvent,
    addSeats: ctx.addSeats
  }
}

export function useBookings() {
  const ctx = useContext(EventBookingContext)
  return {
    bookings: ctx.bookings,
    bookTickets: ctx.bookTickets,
    cancelBooking: ctx.cancelBooking
  }
}

export function useToast() {
  const ctx = useContext(EventBookingContext)
  return {
    toasts: ctx.toasts,
    pushToast: ctx.pushToast,
    dismissToast: ctx.dismissToast
  }
}
