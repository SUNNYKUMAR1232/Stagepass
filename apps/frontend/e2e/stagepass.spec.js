const { test, expect } = require('@playwright/test')
const { randomUUID } = require('node:crypto')
const { createApp, Database } = require('../../backend/dist/app')
const { createAccount } = require('../../backend/dist/accounts')

test.use({ channel: process.env.BROWSER_CHANNEL || 'chrome' })

test('searches past the first catalog page and preserves filters on reload', async ({ page }) => {
  const { preview } = await import('vite')
  const tag = randomUUID()
  const credentials = { email: tag + '@example.org', password: randomUUID() }
  process.env.JWT_SECRET = randomUUID()
  process.env.APP_ORIGIN = 'http://localhost:5189'
  const app = await createApp()
  const db = app.get(Database)
  let server
  try {
    await app.listen(0, '127.0.0.1')
    process.env.API_TARGET = await app.getUrl()
    server = await preview({ preview: { port: 5189, strictPort: true } })
    await createAccount(db, { ...credentials, name: 'Reader' })
    const start = Date.now() + 86400000
    await db.$transaction(Array.from({ length: 13 }, (_, i) => db.event.create({ data: {
      name: tag + ' show ' + i, eventCode: tag + '-' + i, venue: tag, category: 'concert',
      startsAt: new Date(start + i * 60000), ticketPriceMinor: 5000,
      inventory: { create: { totalSeats: 10, availableSeats: 10 } }
    } })))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(process.env.APP_ORIGIN)
    await page.getByText('Sign in or register').click()
    await page.getByLabel('Email').fill(credentials.email)
    await page.getByLabel('Password', { exact: true }).fill(credentials.password)
    await page.locator('[type=submit]').click()
    const search = page.getByLabel('Search events')
    await search.fill(tag)
    const cards = page.getByText('Book Pass', { exact: true })
    await expect(cards).toHaveCount(10)
    await page.getByRole('button', { name: 'Load more events' }).scrollIntoViewIfNeeded()
    await expect(cards).toHaveCount(13)
    await expect(page.getByText(tag + ' show 12').first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Load more events' })).toHaveCount(0)
    await search.fill(tag + ' show 12')
    await expect(cards).toHaveCount(1)
    await page.reload()
    await expect(search).toHaveValue(tag + ' show 12')
    await expect(cards).toHaveCount(1)
  } finally {
    await server?.close()
    await db.event.deleteMany({ where: { venue: tag } })
    await db.user.deleteMany({ where: { email: credentials.email } })
    await app.close()
  }
})

for (const scenario of ['lost confirmation', 'account change in another tab']) {
  test(scenario, async ({ page, context }) => {
    const { preview } = await import('vite')
    const code = randomUUID().toUpperCase()
    const password = randomUUID()
    const first = 'first-' + code.toLowerCase() + '@example.org'
    const second = 'second-' + code.toLowerCase() + '@example.org'
    process.env.JWT_SECRET = randomUUID()
    process.env.APP_ORIGIN = 'http://localhost:5189'
    const app = await createApp()
    const db = app.get(Database)
    let server
    async function login(tab, email) {
      await tab.getByText('Sign in or register').click()
      await tab.locator('[type=email]').fill(email)
      await tab.locator('[type=password]').fill(password)
      await tab.locator('[type=submit]').click()
      await expect(tab.getByRole('button', { name: /^Profile for / })).toBeVisible()
    }
    try {
      await app.listen(0, '127.0.0.1')
      process.env.API_TARGET = await app.getUrl()
      server = await preview({ preview: { port: 5189, strictPort: true } })
      for (const email of [first, second]) await createAccount(db, { email, password, name: 'Test' })
      const { id } = await db.event.create({ data: {
        eventCode: code, name: code, category: 'concert', venue: 'Hall', ticketPriceMinor: 1000,
        startsAt: new Date(Date.now() + 86400000), inventory: { create: { totalSeats: 1, availableSeats: 1 } }
      } })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(process.env.APP_ORIGIN)
      await login(page, first)
      await page.getByPlaceholder(/Search by event/).fill(code)
      await page.locator('.js-event-card').filter({ hasText: code }).getByText('Book Pass', { exact: true }).click()
      const submit = page.getByRole('button', { name: /Confirm .*10/ })
      const keys = []
      page.on('request', r => {
        if (r.url().endsWith('/book')) keys.push(r.headers()['idempotency-key'])
      })
      if (scenario === 'lost confirmation') {
        await page.route('**/book', async route => {
          const response = await route.fetch()
          expect(response.status()).toBe(201)
          await route.abort()
        }, { times: 1 })
        await submit.click()
        await expect(page.getByText('Request failed')).toBeVisible()
        await page.reload()
        await page.getByRole('button', { name: 'Retry original booking' }).click({ timeout: 5000 })
        await expect(page.getByText('Cancel Pass')).toBeVisible()
        expect(keys).toEqual([expect.any(String), keys[0]])
        expect(await db.booking.count({ where: { eventId: id } })).toBe(1)
      } else {
        const other = await context.newPage()
        await other.emulateMedia({ reducedMotion: 'reduce' })
        await other.goto(process.env.APP_ORIGIN)
        await other.getByRole('button', { name: /^Profile for / }).click()
        await other.getByRole('button', { name: 'Sign out' }).click()
        await login(other, second)
        await submit.click()
        await expect(page.getByText('Sign in or register')).toBeVisible()
        expect(keys).toHaveLength(1)
        expect(await db.booking.count({ where: { eventId: id } })).toBe(0)
        await other.reload()
        await expect(other.getByRole('button', { name: /^Profile for / })).toBeVisible()
      }
    } finally {
      await server?.close()
      await db.booking.deleteMany({ where: { event: { eventCode: code } } })
      await db.event.deleteMany({ where: { eventCode: code } })
      await db.user.deleteMany({ where: { email: { in: [first, second] } } })
      await app.close()
    }
  })
}

test('publish and edit a show, then reserve and cancel a pass', async ({ page }) => {
  test.setTimeout(90000)
  page.setDefaultTimeout(6500)
  const { preview, createServer } = await import('vite')
  const tag = randomUUID()
  const capture = process.env.CAPTURE === '1'
  const code = capture ? 'STG-' + tag.slice(0, 6).toUpperCase() : tag
  const title = capture ? 'Midnight Resonance' : 'Live ' + tag
  const samples = []
  async function audit(name) {
    // Measure the settled theme and dialog, after GSAP fades and CSS transitions.
    await page.waitForTimeout(500)
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter(animation => animation.effect.getComputedTiming().endTime < 1000)
      .map(animation => animation.finished.catch(() => {}))))
    if (!(await page.evaluate(() => !!window.axe))) {
      await page.route('**/test-axe.js', route => route.fulfill({
        path: require.resolve('axe-core/axe.min.js'), contentType: 'application/javascript'
      }), { times: 1 })
      await page.addScriptTag({ url: '/test-axe.js' })
    }
    const findings = await page.evaluate(async () => {
      const { violations } = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
      })
      return violations.map(rule => [rule.id, ...rule.nodes.map(node => node.target.join(' ') + ' ' + node.failureSummary)])
    })
    expect.soft(findings, name).toEqual([])
  }
  async function screenshot(name) {
    await audit(name)
    if (!capture) return
    await page.waitForTimeout(4400)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: '../../docs/screenshots/' + name + '.png', fullPage: name !== 'reserve' })
  }
  const admin = 'admin-' + tag + '@example.org'
  const buyer = 'buyer-' + tag + '@example.org'
  const password = randomUUID()
  process.env.JWT_SECRET = randomUUID()
  process.env.APP_ORIGIN = 'http://localhost:5189'
  const app = await createApp()
  const db = app.get(Database)
  const errors = []
  page.on('pageerror', e => { errors.push(e.message); console.log(e.message) })
  page.on('dialog', d => d.accept())
  const button = name => page.getByRole('button', { name, exact: typeof name === 'string' })
  const dialog = page.getByRole('dialog')
  const row = page.getByRole('row').filter({ hasText: title })
  async function authenticate(email, register = false) {
    await button('Sign in or register').click()
    if (register) {
      await button('Register').click()
      await page.getByPlaceholder('Jordan Taylor').fill('Buyer')
    }
    await dialog.locator('[type=email]').fill(email)
    await dialog.locator('[type=password]').fill(password)
    await dialog.locator('[type=submit]').click()
    await expect(button(/^Profile for /)).toBeVisible()
  }
  let server
  try {
    await app.listen(0, '127.0.0.1')
    process.env.API_TARGET = await app.getUrl()
    if (process.env.TEST_DEV) {
      server = await createServer({ server: { port: 5189, strictPort: true } })
      await server.listen()
    } else {
      server = await preview({ preview: { port: 5189, strictPort: true } })
    }
    page.on('console', msg => { if (msg.type() === 'error') console.log(msg.text()) })
    page.on('requestfailed', r => console.log(r.url(), r.failure()))
    await createAccount(db, { email: admin, password, name: 'Host' }, 'ADMIN')
    if (capture) {
      if (await db.event.count()) throw new Error('Use an empty test catalog for screenshots')
      for (const [name, category, venue, price] of [
        ['Design Assembly', 'conference', 'Meridian Convention Centre', 7500],
        ['City Derby', 'sports', 'Riverside Stadium', 4500],
        ['The Glass Garden', 'theatre', 'Orchid Playhouse', 3200]
      ]) {
        const startsAt = new Date()
        startsAt.setDate(startsAt.getDate() + 18 + samples.length * 3)
        startsAt.setHours(19, 30, 0, 0)
        const event = await db.event.create({ data: {
          name, category, venue, startsAt, ticketPriceMinor: price,
          eventCode: code + '-' + category.toUpperCase(),
          inventory: { create: { totalSeats: 80, availableSeats: 80 } }
        } })
        samples.push(event.id)
      }
    }
    await page.goto(process.env.APP_ORIGIN)
    const opener = button('Sign in or register')
    await opener.click()
    await expect(dialog).toHaveAccessibleName('STAGEPASS Welcome back')
    await expect(dialog.getByLabel('Email')).toBeVisible()
    await audit('sign in')
    await dialog.getByLabel('Close dialog').focus()
    await page.keyboard.press('Shift+Tab')
    await expect(dialog.locator('[type=submit]')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(opener).toBeFocused()
    await authenticate(admin)
    await button('Admin Studio').click()
    await button('Create Event').click()
    await page.getByPlaceholder('STG-2026-SHOW').fill(code)
    await page.getByPlaceholder('Synthwave Nights Live').fill(title)
    await dialog.getByLabel('Venue').fill('Main Hall')
    await dialog.locator('input[type=number]').first().fill('499.50')
    await button('Publish Event').click()
    await expect(dialog).toBeHidden()
    await row.getByLabel('Edit event').click()
    await expect(dialog.getByLabel('Venue')).toHaveValue('Main Hall')
    await page.getByPlaceholder('Grand Arena, City').fill('West Hall')
    await expect(dialog.getByLabel('Venue')).toHaveValue('West Hall')
    await button('Save Changes').click()
    await expect(dialog).toBeHidden()
    await expect(row).toContainText('West Hall')
    await row.getByText('+ Seats').click()
    await button(/Add \+25 Seats/).click()
    await expect(row).toContainText('125')
    await screenshot('admin')
    if (capture) {
      await button('Discover').click()
      await screenshot('discover')
    }
    await button(/^Profile for /).click()
    await button('Sign out').click()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 390, height: 844 })
    await authenticate(buyer, true)
    await expect(button('Admin Studio')).toHaveCount(0)
    await page.getByPlaceholder(/Search by event/).fill(code)
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible()
    await audit('catalog')
    await button('Toggle theme').click()
    await audit('light catalog')
    await button('Toggle theme').click()
    if (capture) await page.getByPlaceholder(/Search by event/).fill(title)
    await page.locator('.js-event-card').filter({ hasText: title }).getByText('Book Pass', { exact: true }).click()
    await screenshot('reserve')
    await db.event.update({ where: { eventCode: code.toUpperCase() }, data: { ticketPriceMinor: 51000 } })
    await button(/Confirm .*499/).click()
    await expect(dialog.getByText(/ticket price changed/)).toBeVisible()
    await button(/Confirm .*510/).click()
    await expect(button('Cancel Pass')).toBeVisible()
    await screenshot('wallet')
    await page.reload()
    await button(/Bookings/).click()
    await button('Cancel Pass').click()
    await expect(page.getByText('Seats Returned')).toBeVisible()
    await screenshot('cancelled')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await button(/^Profile for /).click()
    await button('Sign out').click()
    await page.setViewportSize({ width: 1280, height: 800 })
    await authenticate(admin)
    await button('Admin Studio').click()
    await row.getByLabel('Archive event').click()
    await expect(row).toHaveCount(0)
    expect(errors).toEqual([])
  } catch (error) {
    console.log((await page.locator('body').innerText()).slice(-600))
    throw error
  } finally {
    await server?.close()
    const eventCode = code.toUpperCase()
    await db.booking.deleteMany({ where: { event: { eventCode }, user: { email: buyer } } })
    await db.event.deleteMany({ where: { id: { in: samples } } })
    await db.event.deleteMany({ where: { eventCode, name: title } })
    await db.user.deleteMany({ where: { email: { in: [admin, buyer] } } })
    await app.close()
  }
})
