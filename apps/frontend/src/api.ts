import { QueryClient } from '@tanstack/react-query'

export const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
let accessToken: string | undefined
type Profile = { id: string; name: string; email: string; role: string }
let refreshing: Promise<Profile | undefined> | null

async function request(path: string, method: string, body?: unknown, headers?: Record<string, string>) {
  const response = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    headers: {
      'X-Stagepass': '1',
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...headers
    },
    body: JSON.stringify(body)
  })
  const result = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    const details = result?.error?.code ? result.error : result
    const message =
      path === 'auth/login' && response.status === 401
        ? 'Invalid email or password.'
        : details?.message || 'Service unavailable. Please retry.'
    throw Object.assign(new Error(message), { status: response.status, details })
  }
  return result
}

function refresh(userId?: string) {
  refreshing ??= request('auth/refresh', 'POST', undefined, userId ? { 'X-Stagepass-User': userId } : {})
    .then((data) => {
      accessToken = data.accessToken
      return data.user
    })
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

export async function api(path: string, method = 'GET', body?: unknown, headers?: Record<string, string>) {
  const send = () => request(path, method, body, { ...headers, Authorization: 'Bearer ' + accessToken })
  const previous = accessToken
  const identity = client.getQueryData<{ id: string }>(['session'])?.id
  try {
    return await send()
  } catch (error) {
    if (requestError(error).status !== 401) throw error
    try {
      if (!identity || client.getQueryData<{ id: string }>(['session'])?.id !== identity) throw error
      if (previous === accessToken) await refresh(identity)
      if (client.getQueryData<{ id: string }>(['session'])?.id !== identity) throw error
      return await send()
    } catch (failure) {
      if (
        requestError(failure).status === 401 &&
        identity === client.getQueryData<{ id: string }>(['session'])?.id
      )
        endSession()
      throw failure
    }
  }
}

export function requestError(value: unknown) {
  const error = value instanceof Error ? value : new Error('Request failed')
  const status = 'status' in error && typeof error.status === 'number' ? error.status : 0
  const data = 'details' in error ? error.details : null
  const details =
    data &&
    typeof data === 'object' &&
    'code' in data &&
    data.code === 'PRICE_CHANGED' &&
    'unitPriceMinor' in data &&
    typeof data.unitPriceMinor === 'number'
      ? { code: data.code, unitPriceMinor: data.unitPriceMinor }
      : undefined
  return { status, message: error.message, details }
}
async function profile(included?: Profile): Promise<Profile> {
  const user = included ?? (await api('auth/me'))
  return { ...user, role: user.role.toLowerCase() }
}

export async function restore() {
  try {
    return profile(await refresh())
  } catch (error) {
    if (requestError(error).status === 401) return null
    throw error
  }
}

export async function signIn(email: string, password: string, name?: string) {
  if (name !== undefined) await request('auth/register', 'POST', { email, password, name })
  const data = await request('auth/login', 'POST', { email, password })
  accessToken = data.accessToken
  client.setQueryData(['session'], await profile(data.user))
}

function endSession() {
  accessToken = undefined
  client.removeQueries({ queryKey: ['data'] })
  client.setQueryData(['session'], null)
}

export async function signOut() {
  await refreshing
  await request('auth/logout', 'POST')
  endSession()
}

export function localDate(iso: string) {
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function eventView(row: EventRow) {
  return {
    ...row,
    dateTime: row.startsAt,
    ticketPrice: row.ticketPriceMinor / 100,
    seatsAvailable: row.availableSeats
  }
}

export function bookingView(row: BookingRow) {
  return {
    ...row,
    status: row.status.toLowerCase(),
    tickets: row.ticketCount,
    eventSnapshot: { ...row.event, dateTime: row.event.startsAt },
    totalPrice: Number(row.totalPriceMinor) / 100
  }
}

export type EventRow = {
  id: string
  name: string
  venue: string
  eventCode: string
  category: string
  startsAt: string
  availableSeats: number
  totalSeats: number
  ticketPriceMinor: number
  imageUrl?: string | null
  featured: boolean
  version: number
}
export type BookingRow = {
  id: string
  userId: string
  eventId: string
  status: string
  totalPriceMinor: string
  ticketCount: number
  event: Pick<EventRow, 'name' | 'venue' | 'eventCode' | 'category' | 'startsAt'>
}
