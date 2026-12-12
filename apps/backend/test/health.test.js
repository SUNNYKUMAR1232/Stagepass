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
