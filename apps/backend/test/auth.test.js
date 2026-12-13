const { randomUUID, randomBytes } = require('node:crypto')
const { createApp, Database } = require('../dist/app')
const integration = process.env.DATABASE_URL ? describe : describe.skip

integration('authentication', () => {
  let app, db
  const email = randomUUID() + '@example.org'
  const credentials = { email, password: randomUUID() }
  const origin = 'https://localhost:5173'
  const post = (route, payload, headers = {}) => app.inject({
    method: 'POST', url: '/api/auth/' + route, payload,
    headers: { origin, 'x-stagepass': '1', ...headers }
  })
  const get = (route, token) => app.inject({
    url: '/api/auth/' + route, headers: { authorization: 'Bearer ' + token }
  })
  beforeAll(async () => {
    process.env.JWT_SECRET = randomBytes(32).toString('hex')
    process.env.APP_ORIGIN = origin
    app = await createApp()
    await app.init()
    db = app.get(Database)
  })
  afterAll(async () => {
    await db.user.deleteMany({ where: { email } })
    await app.close()
  })

  test('rejects invalid input and public admin registration', async () => {
    expect((await post('register', { name: 'Test', ...credentials, role: 'ADMIN' })).statusCode).toBe(400)
    expect((await post('register', { name: 'Test', ...credentials, password: 'short' })).statusCode).toBe(400)
  })

  test('admin provisioning creates a new account and cannot overwrite it', async () => {
    const { promisify } = require('node:util')
    const run = promisify(require('node:child_process').execFile)
    const admin = randomUUID() + '@example.org'
    const provision = () => run(process.execPath, [require.resolve('../dist/admin')], {
      env: { ...process.env, ADMIN_EMAIL: admin, ADMIN_PASSWORD: randomUUID(), ADMIN_NAME: 'Test' }
    })
    try {
      await provision()
      expect((await db.user.findUnique({ where: { email: admin } })).role).toBe('ADMIN')
      await expect(provision()).rejects.toMatchObject({ code: 1 })
    } finally {
      await db.user.deleteMany({ where: { email: admin } })
    }
  }, 15000)

  test('register, authenticate, enforce roles, rotate once and revoke', async () => {
    const form = { name: 'Test', ...credentials }
    const registration = await post('register', form)
    expect(registration.statusCode).toBe(201)
    expect(registration.json().role).toBe('USER')
    expect(registration.json()).not.toHaveProperty('passwordHash')
    expect((await db.user.findUnique({ where: { email } })).passwordHash).toMatch(/^\$argon2id\$/)
    expect((await post('register', { ...form, email: email.toUpperCase() })).statusCode).toBe(409)
    expect((await post('login', { email, password: randomUUID() })).statusCode).toBe(401)
    const login = await post('login', credentials)
    expect(login.statusCode).toBe(200)
    const token = login.json().accessToken
    expect(login.json().user).toEqual({ id: registration.json().id, name: 'Test', email, role: 'USER' })
    expect((await get('me', token + 'bad')).statusCode).toBe(401)
    expect((await get('me', token)).json().email).toBe(email)
    expect((await get('admin', token)).statusCode).toBe(403)
    const summary = () => app.inject({ url: '/api/bookings/summary', headers: { authorization: 'Bearer ' + token } })
    expect((await summary()).statusCode).toBe(403)
    await db.user.update({ where: { email }, data: { role: 'ADMIN' } })
    expect((await get('admin', token)).statusCode).toBe(200)
    const report = (await summary()).json()
    expect(report).toMatchObject({ confirmedBookings: expect.any(Number), grossMinor: expect.any(String) })
    expect(report.daily).toHaveLength(30)
    expect(report.daily[0]).toMatchObject({
      day: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      grossMinor: expect.stringMatching(/^\d+$/),
      bookings: expect.any(Number), tickets: expect.any(Number), cancelled: expect.any(Number)
    })
    expect(report.daily[0].day < report.daily[29].day).toBe(true)
    expect(report.topEvents.length).toBeLessThanOrEqual(5)
    const cookie = login.headers['set-cookie'].split(';')[0]
    expect(login.cookies[0]).toMatchObject({ httpOnly: true, secure: true })
    expect((await post('refresh', {}, { cookie, origin: 'https://other.example' })).statusCode).toBe(403)
    expect((await post('refresh', {}, { cookie, 'x-stagepass-user': randomUUID() })).statusCode).toBe(401)
    const owner = registration.json().id
    const results = await Promise.all([1, 2].map(() => post('refresh', {}, { cookie, 'x-stagepass-user': owner })))
    expect(results.map(r => r.statusCode).sort()).toEqual([200, 401])
    const next = results.find(r => r.statusCode === 200)
    expect(next.json().user).toEqual({ id: owner, name: 'Test', email, role: 'ADMIN' })
    const headers = { cookie: next.headers['set-cookie'].split(';')[0] }
    expect((await post('logout', {}, headers)).statusCode).toBe(204)
    expect((await get('me', next.json().accessToken)).statusCode).toBe(401)
    expect((await post('refresh', {}, headers)).statusCode).toBe(401)
  })
})
