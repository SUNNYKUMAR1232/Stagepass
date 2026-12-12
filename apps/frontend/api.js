import { QueryClient } from '@tanstack/react-query'

export const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
let accessToken
let refreshing

async function request(path, method, body, headers) {
  const response = await fetch('/api/' + path, {
    method, credentials: 'same-origin',
    headers: { 'X-Stagepass': '1', ...(body && { 'Content-Type': 'application/json' }), ...headers },
    body: JSON.stringify(body)
  })
  const result = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    const details = result?.error?.code ? result.error : result
    const message = path === 'auth/login' && response.status === 401
      ? 'Invalid email or password.' : details?.message || 'Service unavailable. Please retry.'
    throw Object.assign(new Error(message), { status: response.status, details })
  }
  return result
}

function refresh(userId) {
  refreshing ??= request('auth/refresh', 'POST', undefined, userId ? { 'X-Stagepass-User': userId } : {})
    .then(data => { accessToken = data.accessToken })
    .finally(() => { refreshing = null })
  return refreshing
}

export async function api(path, method = 'GET', body, headers) {
  const send = () => request(path, method, body, { ...headers, Authorization: 'Bearer ' + accessToken })
  const previous = accessToken
  const identity = client.getQueryData(['session'])?.id
  try { return await send() } catch (error) {
    if (error.status !== 401) throw error
    try {
      if (!identity || client.getQueryData(['session'])?.id !== identity) throw error
      if (previous === accessToken) await refresh(identity)
      if (client.getQueryData(['session'])?.id !== identity) throw error
      return await send()
    } catch (failure) {
      if (failure.status === 401 && identity === client.getQueryData(['session'])?.id) endSession()
      throw failure
    }
  }
}

async function profile() {
  const user = await api('auth/me')
  return { ...user, role: user.role.toLowerCase() }
}

export async function restore() {
  try { await refresh() } catch (error) {
    if (error.status === 401) return null
    throw error
  }
  return profile()
}

export async function signIn(email, password, name) {
  if (name !== undefined) await request('auth/register', 'POST', { email, password, name })
  accessToken = (await request('auth/login', 'POST', { email, password })).accessToken
  client.setQueryData(['session'], await profile())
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

export async function collect(path, convert, signal) {
  const rows = []
  let cursor
  do {
    signal.throwIfAborted()
    const page = await api(path + '?limit=100' + (cursor ? '&cursor=' + cursor : ''))
    rows.push(...page.items.map(convert))
    cursor = page.nextCursor
  } while (cursor)
  return rows
}

export function localDate(iso) {
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function eventView(row) {
  return { ...row, dateTime: row.startsAt, ticketPrice: row.ticketPriceMinor / 100,
    seatsAvailable: row.availableSeats }
}

export function bookingView(row) {
  return { ...row, status: row.status.toLowerCase(), tickets: row.ticketCount,
    eventSnapshot: { ...row.event, dateTime: row.event.startsAt }, totalPrice: Number(row.totalPriceMinor) / 100 }
}
