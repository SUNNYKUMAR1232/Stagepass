import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Headers,
  Injectable,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards
} from '@nestjs/common'
import { BookingService } from './booking/use-cases'
import { BookingError } from './booking/domain'
import { z } from 'zod'
import { AccessGuard, AdminGuard } from './auth'
import { Database } from './database'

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
    return z
      .object({ bookedAt: z.iso.datetime().pipe(z.coerce.date()), id: z.uuid() })
      .parse(JSON.parse(Buffer.from(value, 'base64url').toString()))
  } catch {
    throw new BadRequestException('Invalid booking cursor')
  }
}

@Injectable()
export class BookingQueries {
  constructor(private db: Database) {}

  async summary() {
    const [totals, inventory, daily, topEvents] = await this.db.$transaction(
      [
        this.db.booking.aggregate({
          where: { status: 'CONFIRMED' },
          _count: true,
          _sum: { totalPriceMinor: true }
        }),
        this.db.eventInventory.aggregate({
          where: { event: { deletedAt: null } },
          _count: true,
          _sum: { availableSeats: true }
        }),
        this.db.$queryRaw<
          { day: string; grossMinor: string; bookings: number; tickets: number; cancelled: number }[]
        >`
          WITH days AS (
            SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date - n AS day
            FROM generate_series(0, 29) AS n
          ), amounts AS (
            SELECT (booked_at AT TIME ZONE 'UTC')::date AS day,
              SUM(total_price_minor) FILTER (WHERE status = 'CONFIRMED') AS gross,
              COUNT(*) FILTER (WHERE status = 'CONFIRMED') AS bookings,
              SUM(ticket_count) FILTER (WHERE status = 'CONFIRMED') AS tickets,
              COUNT(*) FILTER (WHERE status = 'CANCELLED') AS cancelled
            FROM bookings
            WHERE booked_at >= (SELECT MIN(day)::timestamp AT TIME ZONE 'UTC' FROM days)
            GROUP BY 1
          )
          SELECT to_char(day, 'YYYY-MM-DD') AS day, COALESCE(gross, 0)::text AS "grossMinor",
            COALESCE(bookings, 0)::int AS bookings, COALESCE(tickets, 0)::float8 AS tickets,
            COALESCE(cancelled, 0)::int AS cancelled
          FROM days LEFT JOIN amounts USING (day) ORDER BY day
        `,
        this.db.$queryRaw<{ name: string; code: string; grossMinor: string }[]>`
          SELECT e.name, e.event_code AS code, SUM(b.total_price_minor)::text AS "grossMinor"
          FROM bookings b JOIN events e ON b.event_id = e.id
          WHERE b.status = 'CONFIRMED'
          GROUP BY e.id ORDER BY SUM(b.total_price_minor) DESC, e.id LIMIT 5
        `
      ],
      { isolationLevel: 'RepeatableRead' }
    )
    return {
      confirmedBookings: totals._count,
      daily,
      topEvents,
      grossMinor: String(totals._sum.totalPriceMinor ?? 0),
      totalEvents: inventory._count,
      availableSeats: inventory._sum.availableSeats ?? 0
    }
  }

  async history(userId: string, query: unknown) {
    const input = page.safeParse(query)
    if (!input.success) throw new BadRequestException('Invalid pagination')
    const { limit, cursor, status } = input.data
    const after = cursor === undefined ? null : decodeCursor(cursor)
    const [total, rows] = await this.db.$transaction(
      [
        this.db.booking.count({ where: { userId } }),
        this.db.booking.findMany({
          where: {
            userId,
            status,
            OR: after
              ? [{ bookedAt: { lt: after.bookedAt } }, { bookedAt: after.bookedAt, id: { gt: after.id } }]
              : undefined
          },
          orderBy: [{ bookedAt: 'desc' }, { id: 'asc' }],
          take: limit + 1,
          include: {
            event: {
              select: {
                name: true,
                eventCode: true,
                startsAt: true,
                venue: true,
                category: true,
                deletedAt: true
              }
            }
          }
        })
      ],
      { isolationLevel: 'RepeatableRead' }
    )
    const items = rows.slice(0, limit).map((row) => ({
      ...row,
      totalPriceMinor: row.totalPriceMinor.toString()
    }))
    const last = items.at(-1)
    const nextCursor =
      rows.length > limit && last
        ? Buffer.from(JSON.stringify({ bookedAt: last.bookedAt, id: last.id })).toString('base64url')
        : null
    return { items, nextCursor, total }
  }
}
function mapBookingError(error: unknown): never {
  if (!(error instanceof BookingError)) throw error
  if (error.code === 'NOT_FOUND') throw new NotFoundException(error.message)
  if (error.code === 'INVALID_REQUEST') throw new BadRequestException(error.message)
  throw new ConflictException({
    code: error.code,
    message: error.message,
    unitPriceMinor: error.unitPriceMinor
  })
}

@Controller('api')
@UseGuards(AccessGuard)
export class BookingsController {
  constructor(
    private service: BookingService,
    private queries: BookingQueries
  ) {}

  @Get('bookings/summary')
  @UseGuards(AdminGuard)
  summary() {
    return this.queries.summary()
  }

  @Get('bookings/me')
  history(@Req() req: { user: { id: string } }, @Query() query: unknown) {
    return this.queries.history(req.user.id, query)
  }

  @Post('bookings/:id/cancel')
  @HttpCode(200)
  cancel(@Req() req: { user: { id: string } }, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(req.user.id, id.toLowerCase()).catch(mapBookingError)
  }

  @Post('events/:id/book')
  book(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') key: string,
    @Req() req: { user: { id: string } },
    @Body() body: unknown
  ) {
    const parsed = request.safeParse({ key, body })
    if (!parsed.success)
      throw new BadRequestException(
        'Provide an Idempotency-Key, positive ticketCount and nonnegative expectedUnitPriceMinor in whole minor units'
      )
    return this.service
      .book({
        userId: req.user.id,
        eventId: id.toLowerCase(),
        key,
        ...parsed.data.body
      })
      .catch(mapBookingError)
  }
}
