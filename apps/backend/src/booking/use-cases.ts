import { BookingError, Command, Confirmation, Receipt, replay, requireUpcoming, validate } from './domain'

type OwnedBooking = { eventId: string; startsAt: Date; ticketCount: number; cancelledAt: Date | null }
export interface BookingTransaction {
  claim(command: Command): Promise<Receipt | null>
  event(id: string): Promise<{ price: number; startsAt: Date } | undefined>
  allocate(id: string, count: number): Promise<boolean>
  now(): Promise<Date>
  confirm(data: Confirmation, key: string): Promise<Receipt>
  ownedBooking(userId: string, id: string): Promise<OwnedBooking | undefined>
  restore(eventId: string, count: number): Promise<void>
  markCancelled(userId: string, id: string, at: Date): Promise<void>
}

export interface Transactions {
  run<T>(work: (tx: BookingTransaction) => Promise<T>): Promise<T>
}

export class BookingService {
  constructor(private transactions: Transactions) {}

  async book(command: Command) {
    validate(command)
    const { userId, eventId, ticketCount, expectedUnitPriceMinor, key } = command
    return this.transactions.run(async (tx) => {
      const prior = await tx.claim(command)
      if (prior) return replay(command, prior)
      const event = await tx.event(eventId)
      if (!event) throw new BookingError('NOT_FOUND', 'Event not found')
      if (event.price !== expectedUnitPriceMinor)
        throw new BookingError(
          'PRICE_CHANGED',
          'The ticket price changed. Review the updated total and confirm again.',
          event.price
        )

      const allocated = await tx.allocate(eventId, ticketCount)
      // Check after waiting for inventory locks. Throwing rolls back both allocation and claim.
      const bookedAt = await tx.now()
      requireUpcoming(event.startsAt, bookedAt)
      if (!allocated) throw new BookingError('INSUFFICIENT_SEATS', 'Insufficient seats')
      return tx.confirm(
        {
          userId,
          eventId,
          ticketCount,
          bookedAt,
          unitPriceMinor: event.price,
          totalPriceMinor: BigInt(event.price) * BigInt(ticketCount)
        },
        key
      )
    })
  }

  cancel(userId: string, id: string) {
    return this.transactions.run(async (tx) => {
      const booking = await tx.ownedBooking(userId, id)
      if (!booking) throw new BookingError('NOT_FOUND', 'Booking not found')
      if (booking.cancelledAt) return { id, status: 'CANCELLED', cancelledAt: booking.cancelledAt }

      await tx.restore(booking.eventId, booking.ticketCount)
      const cancelledAt = await tx.now()
      requireUpcoming(booking.startsAt, cancelledAt)
      await tx.markCancelled(userId, id, cancelledAt)
      return { id, status: 'CANCELLED', cancelledAt }
    })
  }
}
