import {
  BadRequestException, Body, ConflictException, Controller, Headers, Injectable,
  Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards
} from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { AccessGuard, AdminGuard } from './auth'
import { checkShowtime, Database } from './database'

const request = z.object({
  key: z.string().regex(/^[!-~]{1,128}$/),
  body: z.strictObject({ ticketCount: z.int32().positive(), expectedUnitPriceMinor: z.int32().nonnegative() })
})

const page = z.strictObject({
  status: z.enum(['CONFIRMED', 'CANCELLED']).optional(),
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().min(1).max(100)).default(20),
  cursor: z.string().max(256).optional()
})

function decodeCursor(value: string) {
  try {
    return z.object({ bookedAt: z.iso.datetime().pipe(z.coerce.date()), id: z.uuid() })
      .parse(JSON.parse(Buffer.from(value, 'base64url').toString()))
  } catch {
    throw new BadRequestException('Invalid booking cursor')
  }
}

type Command = { userId: string, eventId: string, key: string } & z.infer<typeof request>['body']

@Injectable()
export class BookingService {
  constructor(private db: Database) {}

  async summary() {
    const [totals, inventory] = await this.db.$transaction([
      this.db.booking.aggregate({
        where: { status: 'CONFIRMED' }, _count: true, _sum: { totalPriceMinor: true }
      }),
      this.db.eventInventory.aggregate({
        where: { event: { deletedAt: null } }, _count: true, _sum: { availableSeats: true }
      })
    ], { isolationLevel: 'RepeatableRead' })
    return { confirmedBookings: totals._count, grossMinor: String(totals._sum.totalPriceMinor ?? 0),
      totalEvents: inventory._count, availableSeats: inventory._sum.availableSeats ?? 0 }
  }

  async history(userId: string, query: unknown) {
    const input = page.safeParse(query)
    if (!input.success) throw new BadRequestException('Invalid pagination')
    const { limit, cursor, status } = input.data
    const after = cursor === undefined ? null : decodeCursor(cursor)
    const [total, rows] = await this.db.$transaction([
      this.db.booking.count({ where: { userId } }),
      this.db.booking.findMany({
      where: {
        userId, status,
        OR: after ? [
          { bookedAt: { lt: after.bookedAt } },
          { bookedAt: after.bookedAt, id: { gt: after.id } }
        ] : undefined
      },
      orderBy: [{ bookedAt: 'desc' }, { id: 'asc' }],
      take: limit + 1,
      include: { event: { select: {
        name: true, eventCode: true, startsAt: true, venue: true, category: true, deletedAt: true
      } } }
    })], { isolationLevel: 'RepeatableRead' })
    const items = rows.slice(0, limit).map(row => ({
      ...row, totalPriceMinor: row.totalPriceMinor.toString()
    }))
    const last = items.at(-1)
    const nextCursor = rows.length > limit && last
      ? Buffer.from(JSON.stringify({ bookedAt: last.bookedAt, id: last.id })).toString('base64url')
      : null
    return { items, nextCursor, total }
  }

  cancel(userId: string, id: string) {
    return this.db.$transaction(async tx => {
      // Keep the event's start time stable even when the event has been archived.
      const [event] = await tx.$queryRaw<{ id: string, starts_at: Date }[]>`
        SELECT e.id, e.starts_at FROM events e JOIN bookings b ON b.event_id = e.id
        WHERE b.id = ${id}::uuid AND b.user_id = ${userId}::uuid FOR SHARE OF e`
      if (!event) throw new NotFoundException('Booking not found')

      const [booking] = await tx.$queryRaw<{ ticket_count: number, cancelled_at: Date | null }[]>`
        SELECT ticket_count, cancelled_at FROM bookings
        WHERE id = ${id}::uuid AND user_id = ${userId}::uuid FOR UPDATE`
      if (!booking) throw new NotFoundException('Booking not found')
      if (booking.cancelled_at) return { id, status: 'CANCELLED', cancelledAt: booking.cancelled_at }

      await tx.eventInventory.update({
        where: { eventId: event.id },
        data: { availableSeats: { increment: booking.ticket_count } }
      })
      const cancelledAt = await checkShowtime(tx, event.starts_at)
      return tx.booking.update({
        where: { id, userId, status: 'CONFIRMED' },
        data: { status: 'CANCELLED', cancelledAt },
        select: { id: true, status: true, cancelledAt: true }
      })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted })
  }

  book(command: Command) {
    const { userId, eventId, key, ticketCount, expectedUnitPriceMinor } = command
    const where = { userId_key: { userId, key } }
    return this.db.$transaction(async tx => {
      // A conflicting insert waits until the first transaction commits or rolls back.
      const claim = await tx.bookingKey.createMany({ data: [{ userId, eventId, key, ticketCount }], skipDuplicates: true })
      if (!claim.count) {
        const prior = await tx.bookingKey.findUniqueOrThrow({ where })
        const receipt = prior.response as Prisma.JsonObject | null
        if (prior.eventId !== eventId || prior.ticketCount !== ticketCount ||
            receipt?.unitPriceMinor !== expectedUnitPriceMinor)
          throw new ConflictException('Idempotency key already used for a different booking')
        return prior.response
      }

      const [event] = await tx.$queryRaw<{ price: number, starts_at: Date }[]>`
        SELECT ticket_price_minor AS price, starts_at FROM events
        WHERE id = ${eventId}::uuid AND deleted_at IS NULL FOR SHARE`
      if (!event) throw new NotFoundException('Event not found')
      if (event.price !== expectedUnitPriceMinor) throw new ConflictException({
        code: 'PRICE_CHANGED', unitPriceMinor: event.price,
        message: 'The ticket price changed. Review the updated total and confirm again.'
      })

      const allocated = await tx.$executeRaw`
        UPDATE event_inventory SET available_seats = available_seats - ${ticketCount}::int
        WHERE event_id = ${eventId}::uuid AND available_seats >= ${ticketCount}`
      const bookedAt = await checkShowtime(tx, event.starts_at)
      if (!allocated) throw new ConflictException({ code: 'INSUFFICIENT_SEATS', message: 'Insufficient seats' })

      const booking = await tx.booking.create({ data: {
        userId, eventId, ticketCount, unitPriceMinor: event.price, bookedAt,
        totalPriceMinor: BigInt(event.price) * BigInt(ticketCount)
      } })
      const response = {
        ...booking, bookedAt: booking.bookedAt.toISOString(), cancelledAt: null,
        totalPriceMinor: booking.totalPriceMinor.toString()
      }
      await tx.bookingKey.update({ where, data: { response } })
      return response
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted })
  }
}

@Controller('api')
@UseGuards(AccessGuard)
export class BookingsController {
  constructor(private service: BookingService) {}

  @Get('bookings/summary')
  @UseGuards(AdminGuard)
  summary() { return this.service.summary() }

  @Get('bookings/me')
  history(@Req() req: { user: { id: string } }, @Query() query: unknown) {
    return this.service.history(req.user.id, query)
  }

  @Post('bookings/:id/cancel')
  @HttpCode(200)
  cancel(@Req() req: { user: { id: string } }, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(req.user.id, id.toLowerCase())
  }

  @Post('events/:id/book')
  book(@Param('id', ParseUUIDPipe) id: string, @Headers('idempotency-key') key: string,
       @Req() req: { user: { id: string } }, @Body() body: unknown) {
    const parsed = request.safeParse({ key, body })
    if (!parsed.success) throw new BadRequestException('Provide an Idempotency-Key, positive ticketCount and nonnegative expectedUnitPriceMinor in whole minor units')
    return this.service.book({
      userId: req.user.id, eventId: id.toLowerCase(), key, ...parsed.data.body
    })
  }
}
