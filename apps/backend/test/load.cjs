// Local-only HTTP smoke load. Run against the migrated development database.
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { createApp, Database } = require('../dist/app')
const { createAccount } = require('../dist/accounts')

async function burst(label, count, send) {
  const start = performance.now()
  const samples = await Promise.all(Array.from({ length: count }, async () => {
    const before = performance.now()
    const response = await send()
    await response.text()
    return { status: response.status, ms: performance.now() - before }
  }))
  const elapsed = performance.now() - start
  const times = samples.map(x => x.ms).sort((a, b) => a - b)
  const percentile = p => Math.round(times[Math.ceil(count * p) - 1])
  const statuses = {}
  for (const { status } of samples) statuses[status] = (statuses[status] ?? 0) + 1
  console.log(JSON.stringify({ label, count, statuses, elapsedMs: Math.round(elapsed),
    p50ms: percentile(.5), p95ms: percentile(.95), p99ms: percentile(.99) }))
  return statuses
}

async function main() {
  const url = new URL(process.env.DATABASE_URL)
  assert(['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname === '/stagepass',
    'Use the local Stagepass database')
  process.env.NODE_ENV = 'test'
  process.env.JWT_SECRET = randomUUID()
  process.env.APP_ORIGIN = 'http://localhost:5173'
  const app = await createApp()
  const db = app.get(Database)
  const tag = randomUUID()
  const credentials = { email: tag + '@example.org', password: randomUUID() }
  try {
    await app.listen(0, '127.0.0.1')
    const base = await app.getUrl() + '/api/'
    await createAccount(db, { name: 'Load test', ...credentials })
    const login = await fetch(base + 'auth/login', {
      method: 'POST', body: JSON.stringify(credentials),
      headers: { 'content-type': 'application/json', origin: process.env.APP_ORIGIN, 'x-stagepass': '1' }
    })
    assert.equal(login.status, 200)
    const headers = { authorization: 'Bearer ' + (await login.json()).accessToken }
    const event = await db.event.create({ data: {
      eventCode: tag, name: tag, venue: 'Test', category: 'test',
      startsAt: new Date(Date.now() + 3600000), ticketPriceMinor: 49950,
      inventory: { create: { totalSeats: 10, availableSeats: 10 } }
    } })
    const path = base + 'events/' + event.id
    assert.deepEqual(await burst('search', 100, () =>
      fetch(base + 'events/search?q=' + tag, { headers })), { 200: 100 })
    assert.deepEqual(await burst('booking', 100, () => fetch(path + '/book', {
      method: 'POST', body: '{"ticketCount":1,"expectedUnitPriceMinor":49950}',
      headers: { ...headers, 'content-type': 'application/json', 'idempotency-key': randomUUID() }
    })), { 201: 10, 409: 90 })
    const where = { eventId: event.id }
    const bookings = await db.booking.findMany({ where })
    assert.equal(bookings.length, 10)
    assert.equal((await db.eventInventory.findUnique({ where })).availableSeats, 0)
    assert.deepEqual(await burst('cancel', 20, () =>
      fetch(base + 'bookings/' + bookings[0].id + '/cancel', { method: 'POST', headers })), { 200: 20 })
    assert.equal((await db.eventInventory.findUnique({ where })).availableSeats, 1)
  } finally {
    try {
      await db.$transaction([
        db.booking.deleteMany({ where: { event: { eventCode: tag } } }),
        db.event.deleteMany({ where: { eventCode: tag } }),
        db.user.deleteMany({ where: { email: credentials.email } })
      ])
    } finally { await app.close() }
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
