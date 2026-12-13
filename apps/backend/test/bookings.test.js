const { randomUUID } = require('node:crypto')
const { createApp, Database } = require('../dist/app')
const { createAccount } = require('../dist/accounts')

;(process.env.DATABASE_URL ? describe : describe.skip)('booking engine', () => {
  let app, db, token, user, eventId
  const tag = randomUUID()
  const email = tag + '@example.org'
  const otherEmail = 'other-' + email
  let otherToken
  const cancel = (id, bearer = token) => app.inject({
    method: 'POST', url: '/api/bookings/' + id + '/cancel',
    headers: { authorization: 'Bearer ' + bearer }
  })
  const history = (query = '', bearer = token) => app.inject({
    url: '/api/bookings/me' + query, headers: { authorization: 'Bearer ' + bearer }
  })
  const origin = 'https://localhost:5173'
  const book = (ticketCount, key = randomUUID(), id = eventId, expectedUnitPriceMinor = 49950) => app.inject({
    method: 'POST', url: '/api/events/' + id + '/book',
    headers: { authorization: 'Bearer ' + token, 'idempotency-key': key },
    payload: { ticketCount, expectedUnitPriceMinor }
  })
  const remaining = async () => (await db.eventInventory.findUnique({ where: { eventId } })).availableSeats

  beforeAll(async () => {
    process.env.JWT_SECRET = randomUUID()
    process.env.APP_ORIGIN = origin
    app = await createApp()
    await app.init()
    db = app.get(Database)
    const payload = { email, password: randomUUID() }
    user = await createAccount(db, { ...payload, name: 'Buyer' })
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload,
      headers: { origin, 'x-stagepass': '1' } })
    token = login.json().accessToken
    payload.email = otherEmail
    await createAccount(db, { ...payload, name: 'Other' })
    otherToken = (await app.inject({ method: 'POST', url: '/api/auth/login', payload,
      headers: { origin, 'x-stagepass': '1' } })).json().accessToken
  })
  beforeEach(async () => {
    const event = await db.event.create({ data: {
      eventCode: randomUUID(), category: tag, venue: 'Hall', name: 'Test',
      startsAt: new Date(Date.now() + 86400000), ticketPriceMinor: 49950,
      inventory: { create: { totalSeats: 10, availableSeats: 10 } }
    } })
    eventId = event.id
  })
  afterAll(async () => {
    try {
      if (db.booking) await db.booking.deleteMany({ where: { userId: user.id } })
      await db.event.deleteMany({ where: { category: tag } })
      await db.user.deleteMany({ where: { email: { in: [email, otherEmail] } } })
    } finally { await app.close() }
  })

  test('only the owner can see or cancel a booking', async () => {
    const { id } = (await book(2)).json()
    expect((await app.inject('/api/bookings/me')).statusCode).toBe(401)
    expect((await cancel(id, '')).statusCode).toBe(401)
    expect((await history('', otherToken)).json().items).toEqual([])
    expect((await cancel(id, otherToken)).statusCode).toBe(404)
    expect((await cancel(randomUUID())).statusCode).toBe(404)
    expect(await remaining()).toBe(8)
  })

  test('wallet filters status before limiting and retains the account total', async () => {
    const before = (await history()).json().items.length
    const old = (await book(1)).json()
    const recent = (await book(1)).json()
    await cancel(old.id)
    const result = (await history('?status=CANCELLED&limit=1')).json()
    expect(result.items[0].id).toBe(old.id)
    expect(result.total).toBe(before + 2)
    expect(result.nextCursor).toBeNull()
    expect((await history('?status=INVALID')).statusCode).toBe(400)
    expect((await history('', otherToken)).json().total).toBe(0)
    expect((await history('?status=CONFIRMED')).json().items.map(b => b.id)).toContain(recent.id)
  })

  test('concurrent cancellation restores only the requested seats once', async () => {
    const { id } = (await book(3)).json()
    await book(2)
    const results = await Promise.all(Array.from({ length: 12 }, () => cancel(id)))
    const receipt = results[0].json()
    expect(receipt).toMatchObject({ id, status: 'CANCELLED', cancelledAt: expect.any(String) })
    for (const result of results) {
      expect(result.statusCode).toBe(200)
      expect(result.json()).toEqual(receipt)
    }
    expect(await remaining()).toBe(8)
    expect((await book(8)).statusCode).toBe(201)
    expect((await cancel(id)).json()).toEqual(receipt)
    expect(await remaining()).toBe(0)
  })

  test('rejects cancellation after start without changing booking or seats', async () => {
    const { id } = (await book(2)).json()
    await db.event.update({ where: { id: eventId }, data: { startsAt: new Date(0) } })
    expect((await cancel(id)).statusCode).toBe(409)
    expect(await remaining()).toBe(8)
    expect((await db.booking.findUnique({ where: { id } })).status).toBe('CONFIRMED')
  })

  test('history pages tied dates and retains archived events and original totals', async () => {
    const a = (await book(2)).json()
    const b = (await book(1)).json()
    await db.booking.updateMany({ where: { eventId }, data: { bookedAt: new Date(Date.now() + 1000) } })
    await db.event.update({ where: { id: eventId }, data: { deletedAt: new Date(), ticketPriceMinor: 1 } })
    expect((await cancel(a.id)).statusCode).toBe(200)
    const first = (await history('?limit=1')).json()
    const second = (await history('?limit=1&cursor=' + first.nextCursor)).json()
    expect([...first.items, ...second.items]).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: a.id, status: 'CANCELLED', totalPriceMinor: '99900',
        event: expect.objectContaining({ name: 'Test' }) }),
      expect.objectContaining({ id: b.id, status: 'CONFIRMED' })
    ]))
    expect((await history('?cursor=bad')).statusCode).toBe(400)
    expect((await history('?limit=101')).statusCode).toBe(400)
  })

  test('rejects missing and stale quotes, then replays only the accepted price', async () => {
    const key = randomUUID()
    const missing = await app.inject({ method: 'POST', url: '/api/events/' + eventId + '/book',
      headers: { authorization: 'Bearer ' + token, 'idempotency-key': key }, payload: { ticketCount: 1 } })
    expect(missing.statusCode).toBe(400)
    await db.event.update({ where: { id: eventId }, data: { ticketPriceMinor: 60000 } })
    const stale = await book(2, key)
    expect(stale.statusCode).toBe(409)
    expect(stale.json().error).toMatchObject({ code: 'PRICE_CHANGED', unitPriceMinor: 60000,
      requestId: stale.headers['x-request-id'] })
    expect(await remaining()).toBe(10)
    expect(await db.bookingKey.count({ where: { eventId } })).toBe(0)
    const accepted = await book(2, key, eventId, 60000)
    expect(accepted.statusCode).toBe(201)
    expect(accepted.json().totalPriceMinor).toBe('120000')
    expect((await book(2, key)).statusCode).toBe(409)
    expect((await book(2, key, eventId, 60000)).json()).toEqual(accepted.json())
    expect(await remaining()).toBe(8)
  })

  test('requires authentication, a key and positive whole tickets', async () => {
    const url = '/api/events/' + eventId + '/book'
    expect((await app.inject({ method: 'POST', url })).statusCode).toBe(401)
    expect((await app.inject({ method: 'POST', url, payload: { ticketCount: 1, expectedUnitPriceMinor: 49950 },
      headers: { authorization: 'Bearer ' + token } })).statusCode).toBe(400)
    for (const count of [0, -1, 1.5, '2'])
      expect((await book(count)).statusCode).toBe(400)
    expect(await remaining()).toBe(10)
  })

  test('rejects missing, started and archived events', async () => {
    expect((await book(1, randomUUID(), randomUUID())).statusCode).toBe(404)
    await db.event.update({ where: { id: eventId }, data: { startsAt: new Date(0) } })
    expect((await book(1)).statusCode).toBe(409)
    await db.event.update({ where: { id: eventId }, data: { deletedAt: new Date() } })
    expect((await book(1)).statusCode).toBe(404)
    expect(await remaining()).toBe(10)
  })

  test('concurrent retries share one confirmation and preserve the original price', async () => {
    const key = randomUUID()
    const replies = await Promise.all(Array.from({ length: 8 }, () => book(2, key)))
    const receipt = replies[0].json()
    expect(receipt).toMatchObject({ eventId, ticketCount: 2, status: 'CONFIRMED',
      unitPriceMinor: 49950, totalPriceMinor: '99900' })
    for (const reply of replies) {
      expect(reply.statusCode).toBe(201)
      expect(reply.json()).toEqual(receipt)
    }
    await db.event.update({ where: { id: eventId }, data: { ticketPriceMinor: 1 } })
    expect((await book(2, key)).json()).toEqual(receipt)
    expect((await book(1, key)).statusCode).toBe(409)
    expect((await book(2, key, randomUUID())).statusCode).toBe(409)
    expect(await remaining()).toBe(8)
  })

  test('100 requests competing for 10 seats cannot oversell', async () => {
    const results = await Promise.all(Array.from({ length: 100 }, () => book(1)))
    expect(results.filter(r => r.statusCode === 201)).toHaveLength(10)
    expect(results.filter(r => r.statusCode === 409)).toHaveLength(90)
    expect(await remaining()).toBe(0)
    expect(await db.booking.count({ where: { eventId } })).toBe(10)
  }, 30000)

  test.each([
    ['booking', 'create'],
    ['bookingKey', 'update']
  ])('failure in %s.%s rolls back booking, allocation and key', async (model, operation) => {
    const { BookingService } = require('../dist/booking/use-cases')
    const { PrismaTransactions } = require('../dist/booking/prisma-transactions')
    const failing = db.$extends({
      query: { [model]: { async [operation]() { throw new Error('write failed') } } }
    })
    const key = randomUUID()
    await expect(new BookingService(new PrismaTransactions(failing)).book({
      userId: user.id, eventId, key, ticketCount: 3, expectedUnitPriceMinor: 49950
    })).rejects.toThrow('write failed')
    expect(await remaining()).toBe(10)
    expect(await db.booking.count({ where: { eventId } })).toBe(0)
    expect(await db.bookingKey.count({ where: { eventId } })).toBe(0)
    expect((await book(3, key)).statusCode).toBe(201)
  })

  test('failed allocation releases the key and leaves inventory intact', async () => {
    const key = randomUUID()
    const conflict = await book(11, key)
    expect(conflict.statusCode).toBe(409)
    expect(conflict.json().error).toMatchObject({ code: 'INSUFFICIENT_SEATS',
      message: 'Insufficient seats', requestId: conflict.headers['x-request-id'] })
    expect(await remaining()).toBe(10)
    expect((await book(10, key)).statusCode).toBe(201)
  })
})
