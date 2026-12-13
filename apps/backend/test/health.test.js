const { createApp, Database } = require('../dist/app')
let app
beforeAll(async () => {
  app = await createApp()
  await app.init()
})
afterAll(() => app.close())

test('liveness is independent of database availability', async () => {
  expect((await app.inject('/health/live')).statusCode).toBe(200)
})

test('OpenAPI covers booking inputs, search, admin and session endpoints', async () => {
  const response = await app.inject('/api/openapi.json')
  expect(response.statusCode).toBe(200)
  const { paths } = response.json()
  expect(paths['/api/events/{id}/book'].post.requestBody.required).toBe(true)
  expect(paths['/api/events/search'].get.parameters.some(p => p.name === 'cursor')).toBe(true)
  expect(paths['/api/events'].post.security).toEqual([{ bearer: [] }])
  expect(paths['/api/auth/refresh'].post).toBeDefined()
  expect(paths['/api/bookings/me'].get).toBeDefined()
  for (const item of Object.values(paths)) {
    for (const op of Object.values(item)) {
      const status = Object.keys(op.responses).find(code => code.startsWith('2'))
      if (status !== '204') expect(op.responses[status].content['application/json'].schema.type).toBe('object')
    }
  }
})

test('readiness fails when PostgreSQL is unavailable', async () => {
  const query = jest.spyOn(app.get(Database), '$queryRaw').mockRejectedValueOnce(new Error())
  expect((await app.inject('/health/ready')).statusCode).toBe(503)
  query.mockRestore()
})

const integration = process.env.DATABASE_URL ? test : test.skip
integration('readiness connects to PostgreSQL', async () => {
  expect((await app.inject('/health/ready')).statusCode).toBe(200)
  await app.get(Database).user.count()
})

test('NanoVercel serves the production UI on the API port without exposing files outside dist', async () => {
  const combined = await createApp({ serveWeb: true })
  try {
    await combined.init()
    const home = await combined.inject('/')
    expect(home.statusCode).toBe(200)
    expect(home.headers['content-security-policy']).toContain("script-src 'self'")
    const src = home.body.match(/src="(\/assets\/[^"]+\.js)"/)[1]
    expect((await combined.inject(src)).headers['content-type']).toContain('javascript')
    expect((await combined.inject('/package.json')).statusCode).toBe(404)
    expect((await combined.inject('/api/events')).statusCode).toBe(401)
  } finally {
    await combined.close()
  }
})
