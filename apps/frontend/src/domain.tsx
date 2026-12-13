import type { eventView, bookingView } from './api'
export type Show = ReturnType<typeof eventView>
export type Pass = ReturnType<typeof bookingView>
export type ShowForm = Pick<Show, 'name' | 'eventCode' | 'category' | 'dateTime' | 'venue'> & {
  ticketPrice: number | string
  seatsAvailable: number | string
  imageUrl?: string
}
type Validation = { valid: true; error: null } | { valid: false; error: string }
export const CATEGORY_META: Record<
  string,
  Record<'label' | 'badge' | 'strip' | 'glow' | 'bar' | 'dot', string>
> = {
  concert: {
    label: 'Concert',
    badge: 'violet',
    strip: 'bg-gradient-to-r from-violet-500 via-fuchsia-500 to-purple-500',
    glow: 'from-violet-500/30 via-fuchsia-500/10 to-transparent',
    bar: 'bg-violet-500',
    dot: 'bg-violet-500'
  },
  conference: {
    label: 'Conference',
    badge: 'cyan',
    strip: 'bg-gradient-to-r from-cyan-500 via-sky-400 to-blue-500',
    glow: 'from-cyan-500/30 via-sky-500/10 to-transparent',
    bar: 'bg-cyan-500',
    dot: 'bg-cyan-500'
  },
  sports: {
    label: 'Sports',
    badge: 'lime',
    strip: 'bg-gradient-to-r from-lime-400 via-emerald-400 to-green-500',
    glow: 'from-lime-500/30 via-emerald-500/10 to-transparent',
    bar: 'bg-lime-500',
    dot: 'bg-lime-500'
  },
  theatre: {
    label: 'Theatre',
    badge: 'amber',
    strip: 'bg-gradient-to-r from-amber-400 via-orange-400 to-rose-500',
    glow: 'from-amber-500/30 via-orange-500/10 to-transparent',
    bar: 'bg-amber-500',
    dot: 'bg-amber-500'
  }
}

export function offsetDateIso(daysOffset: number, hours = 19, minutes = 30) {
  const d = new Date()
  d.setDate(d.getDate() + daysOffset)
  d.setHours(hours, minutes, 0, 0)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatPrice(amount: number) {
  return `$${Number(amount || 0).toLocaleString('en-US')}`
}

/** Pure domain helpers */
export function isEventPast(event: Show, now = new Date()) {
  if (!event?.dateTime) return false
  return new Date(event.dateTime).getTime() <= now.getTime()
}

export function isEventSoldOut(event: Show) {
  return !event || event.seatsAvailable <= 0
}

export function canBookEvent(event: Show, now = new Date()) {
  return Boolean(event) && !isEventPast(event, now) && !isEventSoldOut(event)
}

export function validateTicketBooking(
  event: Show | undefined,
  tickets: number,
  now = new Date()
): Validation {
  if (!event) return { valid: false, error: 'Event not found.' }
  if (isEventPast(event, now)) {
    return { valid: false, error: 'Cannot book tickets for an event that has already started.' }
  }
  const num = Number(tickets)
  if (!Number.isInteger(num) || num < 1) {
    return { valid: false, error: 'Ticket count must be a whole number of at least 1.' }
  }
  if (num > event.seatsAvailable) {
    return {
      valid: false,
      error: `Only ${event.seatsAvailable} seat${event.seatsAvailable === 1 ? '' : 's'} remaining.`
    }
  }
  return { valid: true, error: null }
}

export function validateEventForm(data: ShowForm, existingEvents: Show[], editingId?: string): Validation {
  const code = (data.eventCode || '').trim().toUpperCase()
  if (!code) return { valid: false, error: 'Event code is required.' }
  const duplicate = existingEvents.find((e) => e.eventCode.toUpperCase() === code && e.id !== editingId)
  if (duplicate) {
    return { valid: false, error: `Event code "${code}" is already in use.` }
  }
  if (!(data.name || '').trim()) return { valid: false, error: 'Event name is required.' }
  if (!(data.venue || '').trim()) return { valid: false, error: 'Venue is required.' }
  if (!data.dateTime) return { valid: false, error: 'Date and time are required.' }

  const price = Number(data.ticketPrice)
  if (Number.isNaN(price) || price < 0) {
    return { valid: false, error: 'Ticket price must be a non-negative number.' }
  }

  const seats = Number(data.seatsAvailable)
  if (!Number.isInteger(seats) || seats < 0) {
    return { valid: false, error: 'Available seats must be a whole number (0 or more).' }
  }

  return { valid: true, error: null }
}

export function canCancelBooking(
  booking: Pass,
  liveEvent: Pick<Show, 'dateTime'> | undefined,
  currentUserId: string,
  now = new Date()
) {
  if (!booking || !currentUserId) return false
  if (booking.userId !== currentUserId) return false
  if (booking.status !== 'confirmed') return false
  const eventDate = liveEvent?.dateTime || booking.eventSnapshot?.dateTime
  if (!eventDate) return false
  return new Date(eventDate).getTime() > now.getTime()
}

export function formatEventDate(isoString: string) {
  const d = new Date(isoString)
  if (Number.isNaN(d.getTime())) {
    return { month: 'TBD', day: '--', full: 'TBD', time: '--:--' }
  }
  return {
    month: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
    day: String(d.getDate()).padStart(2, '0'),
    full: d.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }),
    time: d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  }
}
