const { test, expect } = require('@playwright/test')
const { readFile } = require('node:fs/promises')

test.use({ channel: process.env.BROWSER_CHANNEL || 'chrome', viewport: { width: 375, height: 800 } })

test('downloads and prints only the selected confirmed ticket', async ({ page }) => {
  const { preview } = await import('vite')
  const server = await preview({ preview: { port: 5193, strictPort: true } })
  try {
    const user = { id: '1', name: 'Guest', email: 'guest@example.org', role: 'USER' }
    const booking = {
      id: '85775a1d-b9b6-4ad4-887a-13c283180ae8',
      userId: user.id,
      eventId: '2',
      ticketCount: 2,
      totalPriceMinor: '8500',
      status: 'CONFIRMED',
      event: {
        name: 'Midnight Frequency',
        eventCode: 'NIGHT-26',
        venue: 'The Glasshouse, Mumbai',
        category: 'concert',
        startsAt: '2035-06-02T14:00:00Z'
      }
    }
    const responses = {
      'auth/refresh': { accessToken: 'sample', user },
      'auth/me': user,
      'bookings/me': { items: [booking, { ...booking, id: 'cancelled', status: 'CANCELLED' }], total: 2 }
    }
    await page.route('**/api/**', (route) =>
      route.fulfill({
        json: responses[new URL(route.request().url()).pathname.slice(5)] ?? { items: [], nextCursor: null }
      })
    )
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('http://localhost:5193')
    await page
      .getByRole('button', { name: /Bookings/ })
      .first()
      .click({ timeout: 8000 })
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download ticket' }).click()
    const file = await download
    expect(file.suggestedFilename()).toBe('Stagepass-NIGHT-26-' + booking.id + '.png')
    const data = await readFile(await file.path())
    await test.info().attach('ticket', { body: data, contentType: 'image/png' })
    expect(data.readUInt32BE(16)).toBe(2400)
    await page.evaluate(() => {
      window.print = () => {
        const ticket = document.querySelector('body > canvas.ticket-print')
        window.printCheck = {
          image: ticket.toDataURL(),
          appHidden: !document.getElementById('root').offsetWidth,
          visible: ticket.offsetWidth > 0
        }
      }
    })
    await page.emulateMedia({ media: 'print' })
    await page.getByRole('button', { name: 'Print ticket' }).click()
    const result = await page.evaluate(() => window.printCheck)
    expect(result.appHidden && result.visible).toBe(true)
    expect(result.image === 'data:image/png;base64,' + data.toString('base64')).toBe(true)
    await expect(page.locator('.ticket-print')).toHaveCount(0)
  } finally {
    await server.close()
  }
})
