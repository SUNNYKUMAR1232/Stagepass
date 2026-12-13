import { afterEach, expect, test, vi } from 'vitest'
import { client, restore, signIn } from './api'

afterEach(() => {
  vi.unstubAllGlobals()
  client.clear()
})

test('login and restore each need only one request when the API includes the profile', async () => {
  const user = { id: '1', name: 'Test', email: 'test@example.org', role: 'ADMIN' }
  const fetch = vi.fn(async () => Response.json({ accessToken: 'test', user }))
  vi.stubGlobal('fetch', fetch)
  await signIn(user.email, 'test')
  expect(client.getQueryData(['session'])).toEqual({ ...user, role: 'admin' })
  expect(await restore()).toEqual({ ...user, role: 'admin' })
  expect(fetch.mock.calls).toHaveLength(2)
})
