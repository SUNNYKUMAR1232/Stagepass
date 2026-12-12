const { BookingService } = require('../dist/booking/use-cases')
const command = { userId: 'buyer', eventId: 'show', key: 'intent', ticketCount: 2, expectedUnitPriceMinor: 4500 }

function setup(overrides = {}) {
  const tx = {
    claim: jest.fn(async () => null),
    event: jest.fn(async () => ({ price: 4500, startsAt: new Date(2000) })),
    allocate: jest.fn(async () => true),
    now: jest.fn(async () => new Date(1000)),
    confirm: jest.fn(async data => data),
    ...overrides
  }
  return { service: new BookingService({ run: work => work(tx) }), tx }
}

test.each([0, -1, 1.5, 2147483648])('invalid ticket count %s never claims inventory', async ticketCount => {
  const { service, tx } = setup()
  await expect(service.book({ ...command, ticketCount })).rejects.toMatchObject({ code: 'INVALID_REQUEST' })
  expect(tx.claim).not.toHaveBeenCalled()
})

test('quote mismatch is rejected before allocation', async () => {
  const { service, tx } = setup()
  await expect(service.book({ ...command, expectedUnitPriceMinor: 1 })).rejects.toMatchObject({ code: 'PRICE_CHANGED' })
  expect(tx.allocate).not.toHaveBeenCalled()
})

test('the exact start instant closes reservations', async () => {
  const { service, tx } = setup({ now: async () => new Date(2000) })
  await expect(service.book(command)).rejects.toMatchObject({ code: 'EVENT_STARTED' })
  expect(tx.confirm).not.toHaveBeenCalled()
})

test('uses exact arithmetic for large totals', async () => {
  const { service } = setup({ event: async () => ({ price: 2147483647, startsAt: new Date(2000) }) })
  const receipt = await service.book({ ...command, expectedUnitPriceMinor: 2147483647, ticketCount: 2147483647 })
  expect(receipt.totalPriceMinor).toBe(4611686014132420609n)
})

test('cancelled passes return the prior timestamp without restoring seats', async () => {
  const cancelledAt = new Date(900)
  const restore = jest.fn()
  const { service } = setup({ ownedBooking: async () => ({ cancelledAt }), restore })
  expect(await service.cancel('buyer', 'id')).toEqual({ id: 'id', status: 'CANCELLED', cancelledAt })
  expect(restore).not.toHaveBeenCalled()
})
