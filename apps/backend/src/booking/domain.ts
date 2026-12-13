export type Command = {
  userId: string
  eventId: string
  ticketCount: number
  expectedUnitPriceMinor: number
  key: string
}

export type Receipt = {
  id: string
  userId: string
  eventId: string
  ticketCount: number
  unitPriceMinor: number
  totalPriceMinor: string
  status: 'CONFIRMED'
  bookedAt: string
  cancelledAt: null
}

export type Confirmation = Pick<Receipt, 'userId' | 'eventId' | 'ticketCount' | 'unitPriceMinor'> & {
  bookedAt: Date
  totalPriceMinor: bigint
}

export class BookingError extends Error {
  constructor(
    readonly code:
      | 'EVENT_STARTED'
      | 'NOT_FOUND'
      | 'PRICE_CHANGED'
      | 'KEY_REUSED'
      | 'INVALID_REQUEST'
      | 'INSUFFICIENT_SEATS',
    message: string,
    readonly unitPriceMinor?: number
  ) {
    super(message)
  }
}

export function validate(command: Command) {
  const { ticketCount, expectedUnitPriceMinor } = command
  if (
    !Number.isInteger(ticketCount) ||
    ticketCount < 1 ||
    ticketCount > 2147483647 ||
    !Number.isInteger(expectedUnitPriceMinor) ||
    expectedUnitPriceMinor < 0 ||
    expectedUnitPriceMinor > 2147483647
  )
    throw new BookingError('INVALID_REQUEST', 'Invalid quantity or price')
}

export function requireUpcoming(startsAt: Date, now: Date) {
  if (startsAt <= now) throw new BookingError('EVENT_STARTED', 'Event already started')
}

export function replay(command: Command, receipt: Receipt) {
  if (
    receipt.eventId !== command.eventId ||
    receipt.ticketCount !== command.ticketCount ||
    receipt.userId !== command.userId ||
    receipt.unitPriceMinor !== command.expectedUnitPriceMinor
  )
    throw new BookingError('KEY_REUSED', 'Idempotency key already used for a different booking')
  return receipt
}
