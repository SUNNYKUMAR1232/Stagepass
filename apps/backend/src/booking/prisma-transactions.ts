import { Prisma } from '@prisma/client'
import { Database, databaseTime } from '../database'
import { BookingTransaction, Transactions } from './use-cases'
import { Command, Confirmation, Receipt } from './domain'

export class PrismaTransactions implements Transactions {
  constructor(private db: Database) {}
  run<T>(work: (tx: BookingTransaction) => Promise<T>) {
    return this.db.$transaction((tx) => work(new PrismaBookingTransaction(tx)), {
      isolationLevel: 'ReadCommitted'
    })
  }
}

class PrismaBookingTransaction implements BookingTransaction {
  constructor(private tx: Prisma.TransactionClient) {}

  async claim({ userId, eventId, key, ticketCount }: Command) {
    // A competing insert waits for the first transaction to commit or roll back.
    const result = await this.tx.bookingKey.createMany({
      data: [{ userId, eventId, key, ticketCount }],
      skipDuplicates: true
    })
    if (result.count) return null
    const prior = await this.tx.bookingKey.findUniqueOrThrow({ where: { userId_key: { userId, key } } })
    if (!prior.response) throw new Error('Committed key is missing its receipt')
    return prior.response as Receipt
  }

  async event(id: string) {
    const [event] = await this.tx.$queryRaw<{ price: number; startsAt: Date }[]>`
      SELECT ticket_price_minor AS price, starts_at AS "startsAt" FROM events
      WHERE id = ${id}::uuid AND deleted_at IS NULL FOR SHARE`
    return event
  }

  async allocate(id: string, count: number) {
    const changed = await this.tx.$executeRaw`
      UPDATE event_inventory SET available_seats = available_seats - ${count}::int
      WHERE event_id = ${id}::uuid AND available_seats >= ${count}`
    return changed === 1
  }

  now() {
    return databaseTime(this.tx)
  }

  async confirm(data: Confirmation, key: string) {
    const booking = await this.tx.booking.create({ data })
    const response: Receipt = {
      ...booking,
      status: 'CONFIRMED',
      bookedAt: booking.bookedAt.toISOString(),
      cancelledAt: null,
      totalPriceMinor: booking.totalPriceMinor.toString()
    }
    await this.tx.bookingKey.update({
      where: { userId_key: { userId: data.userId, key } },
      data: { response }
    })
    return response
  }

  async ownedBooking(userId: string, id: string) {
    const [event] = await this.tx.$queryRaw<{ eventId: string; startsAt: Date }[]>`
      SELECT e.id AS "eventId", e.starts_at AS "startsAt" FROM events e JOIN bookings b ON b.event_id = e.id
      WHERE b.id = ${id}::uuid AND b.user_id = ${userId}::uuid FOR SHARE OF e`
    if (!event) return undefined
    const [booking] = await this.tx.$queryRaw<{ ticketCount: number; cancelledAt: Date | null }[]>`
      SELECT ticket_count AS "ticketCount", cancelled_at AS "cancelledAt" FROM bookings
      WHERE id = ${id}::uuid AND user_id = ${userId}::uuid FOR UPDATE`
    return booking && { ...event, ...booking }
  }

  async restore(eventId: string, count: number) {
    await this.tx.eventInventory.update({
      where: { eventId },
      data: { availableSeats: { increment: count } }
    })
  }

  async markCancelled(userId: string, id: string, cancelledAt: Date) {
    await this.tx.booking.update({
      where: { id, userId, status: 'CONFIRMED' },
      data: { status: 'CANCELLED', cancelledAt }
    })
  }
}
