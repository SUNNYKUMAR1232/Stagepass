const { randomUUID } = require('node:crypto')
const { createApp, Database } = require('../dist/app')
const { createAccount } = require('../dist/accounts')

;(process.env.DATABASE_URL ? describe : describe.skip)('events', () => {
  const tag = randomUUID()
  const origin = 'https://localhost:5173'
  const form = {
    eventCode: tag, name: 'Jazz Night', venue: 'Main Hall', category: tag,
    startsAt: new Date(Date.now() + 86400000).toISOString(), ticketPriceMinor: 49950, totalSeats: 10
  }
  let app, db, admin, user
  const call = (method, path, token, payload) => app.inject({
    method, url: '/api/events' + path, payload,
    headers: token ? { authorization: 'Bearer ' + token } : {}
  })
  async function login(role) {
    const payload = { email: role.toLowerCase() + tag + '@example.org', password: randomUUID() }
    await createAccount(db, { ...payload, name: role }, role)
    const result = await app.inject({ method: 'POST', url: '/api/auth/login', payload,
      headers: { origin, 'x-stagepass': '1' } })
    return result.json().accessToken
  }
  beforeAll(async () => {
    process.env.APP_ORIGIN = origin
    process.env.JWT_SECRET = randomUUID()
    app = await createApp()
    await app.init()
    db = app.get(Database)
    admin = await login('ADMIN')
    user = await login('USER')
  })
  afterAll(async () => {
    try {
      if (db.event) await db.event.deleteMany({ where: { category: tag } })
      await db.user.deleteMany({ where: { email: { endsWith: tag + '@example.org' } } })
    } finally { await app.close() }
  })

  test('requires login for reads and admin for writes', async () => {
    expect((await call('GET', '')).statusCode).toBe(401)
    for (const [method, path] of [['POST',''], ['PUT','/'+tag], ['DELETE','/'+tag], ['POST','/'+tag+'/add-seats']])
      expect((await call(method, path, user)).statusCode).toBe(403)
  })

  test('rejects invalid event data and pagination', async () => {
    for (const input of [{ ticketPriceMinor: 1.2 }, { totalSeats: -1 }, { startsAt: new Date(0).toISOString() }])
      expect((await call('POST', '', admin, { ...form, ...input })).statusCode).toBe(400)
    expect((await call('GET', '?limit=101', user)).statusCode).toBe(400)
  })

  test('creates, edits and archives without losing concurrent seat additions', async () => {
    const response = await call('POST', '', admin, form)
    expect(response.statusCode).toBe(201)
    const path = '/' + response.json().id
    expect((await call('POST', '', admin, form)).statusCode).toBe(409)
    expect((await call('PUT', path, admin, { totalSeats: 1 })).statusCode).toBe(400)
    const edits = await Promise.all(['Jazz Live', 'Late Show'].map(name =>
      call('PUT', path, admin, { name, version: response.json().version })))
    expect(edits.map(r => r.statusCode).sort()).toEqual([200,409])
    expect(edits.find(r => r.statusCode === 200).json().version).toBe(2)
    const add = seats => call('POST', path + '/add-seats', admin, { seats })
    const lookup = jest.spyOn(db.event, 'findFirst')
    expect((await call('GET', path, user)).json().availableSeats).toBe(10)
    expect((await call('GET', path, admin)).json().availableSeats).toBe(10)
    expect(lookup).toHaveBeenCalledTimes(1)
    lookup.mockRestore()
    expect((await add(0)).statusCode).toBe(400)
    await Promise.all([add(3), add(4)])
    expect((await call('GET', path, user)).json()).toMatchObject({ totalSeats: 17, availableSeats: 17 })
    expect((await call('DELETE', path, admin)).statusCode).toBe(204)
    expect((await call('GET', path, user)).statusCode).toBe(404)
    expect((await add(1)).statusCode).toBe(404)
  })

  test('rolls back a seat addition that waits past showtime', async () => {
    const { id } = (await call('POST', '', admin, { ...form, eventCode: randomUUID() })).json()
    let pending
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT event_id FROM event_inventory WHERE event_id = ${id}::uuid FOR UPDATE`
      await db.$executeRaw`UPDATE events SET starts_at = clock_timestamp() + interval '1 second' WHERE id = ${id}::uuid`
      pending = Promise.resolve(call('POST', '/' + id + '/add-seats', admin, { seats: 2 }))
      await new Promise(resolve => setTimeout(resolve, 1300))
    })
    expect((await pending).statusCode).toBe(409)
    expect(await db.eventInventory.findUnique({ where: { eventId: id } }))
      .toMatchObject({ totalSeats: 10, availableSeats: 10 })
    await db.event.update({ where: { id }, data: { deletedAt: new Date() } })
  })

  test('filters and pages matching events with tied dates', async () => {
    for (const price of [300, 100, 200])
      await call('POST', '', admin, { ...form, eventCode: randomUUID(), ticketPriceMinor: price })
    const url = '/search?category=' + tag + '&q=HALL&maxPriceMinor=200&limit=1&sort=price'
    const first = (await call('GET', url, user)).json()
    expect(first.items[0].ticketPriceMinor).toBe(100)
    const second = (await call('GET', url + '&cursor=' + first.nextCursor, user)).json()
    expect(second.items[0].ticketPriceMinor).toBe(200)
    expect(second.nextCursor).toBeNull()
    const list = (await call('GET', '?category=' + tag + '&limit=2', user)).json()
    const rest = (await call('GET', '?category=' + tag + '&cursor=' + list.nextCursor, user)).json()
    expect(rest.items).toHaveLength(1)
    expect(list.items.map(e => e.id)).not.toContain(rest.items[0].id)
  })

  test('matches event codes, includes the start and price bounds and excludes the end', async () => {
    const eventCode = randomUUID()
    const created = await call('POST', '', admin, { ...form, eventCode })
    expect(created.statusCode).toBe(201)
    const path = '/search?q=' + eventCode
    const search = async suffix => (await call('GET', path + suffix, user)).json().items
    expect(await search('&from=' + form.startsAt + '&minPriceMinor=49950&maxPriceMinor=49950'))
      .toEqual([expect.objectContaining({ id: created.json().id })])
    expect(await search('&to=' + form.startsAt)).toEqual([])
    expect(await search('&minPriceMinor=49951')).toEqual([])
    expect((await call('GET', path + '&minPriceMinor=100&maxPriceMinor=99', user)).statusCode).toBe(400)
    expect((await call('GET', path + '&from=' + form.startsAt + '&to=' + form.startsAt, user)).statusCode).toBe(400)
  })
})
