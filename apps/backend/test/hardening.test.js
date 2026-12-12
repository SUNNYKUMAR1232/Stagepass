const { createApp } = require('../dist/app')
let app
beforeAll(async () => {
  app = await createApp()
  await app.init()
})
afterAll(() => app.close())

test('errors have protective headers and distinct server request IDs', async () => {
  const first = await app.inject('/api/events')
  const second = await app.inject('/health/live')
  expect(first.statusCode).toBe(401)
  expect(first.headers['x-content-type-options']).toBe('nosniff')
  expect(first.headers['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(first.headers['cache-control']).toBe('no-store')
  expect(first.headers['x-request-id']).toBeTruthy()
  expect(first.headers['x-request-id']).not.toEqual(second.headers['x-request-id'])
})

test('auth throttling rejects excess requests without blocking probes', async () => {
  const send = () => app.inject({ method: 'POST', url: '/api/auth/login', payload: {} })
  for (let i = 0; i < 30; i++) expect((await send()).statusCode).toBe(403)
  const limited = await send()
  expect(limited.statusCode).toBe(429)
  expect(limited.json().error.code).toBe('RATE_LIMITED')
  expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0)
  expect((await app.inject('/health/live')).statusCode).toBe(200)
})

test('catalog coalesces reads, expires entries and retries failed loads', async () => {
  const { CatalogCache } = require('../dist/operations')
  const cache = new CatalogCache()
  const load = jest.fn().mockResolvedValue(1)
  const now = jest.spyOn(Date, 'now').mockReturnValue(1000)
  try {
    await Promise.all([cache.read('a', load), cache.read('a', load)])
    expect(load).toHaveBeenCalledTimes(1)
    now.mockReturnValue(3100)
    load.mockRejectedValueOnce(new Error('offline'))
    await expect(cache.read('a', load)).rejects.toThrow('offline')
    expect(await cache.read('a', load)).toBe(1)
    expect(load).toHaveBeenCalledTimes(3)
  } finally { now.mockRestore() }
})

test('metrics require a dedicated token and omit request data', async () => {
  const token = require('node:crypto').randomUUID()
  process.env.METRICS_TOKEN = token
  await app.inject('/api/events?q=private-value')
  expect((await app.inject('/metrics')).statusCode).toBe(401)
  const response = await app.inject({ url: '/metrics', headers: { authorization: 'Bearer ' + token } })
  expect(response.statusCode).toBe(200)
  expect(response.body).toContain('stagepass_http_requests_total')
  expect(response.body).not.toContain('private-value')
  delete process.env.METRICS_TOKEN
})
