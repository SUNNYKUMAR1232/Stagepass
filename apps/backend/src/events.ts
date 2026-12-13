import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards
} from '@nestjs/common'
import { Event, EventInventory, Prisma } from '@prisma/client'
import { z } from 'zod'
import { AccessGuard, AdminGuard } from './auth'
import { checkShowtime, Database } from './database'
import { CatalogCache } from './operations'

const text = z.string().trim().min(1).max(200)
const integer = z.int32().nonnegative()
const date = z.iso
  .datetime({ offset: true })
  .transform((s) => new Date(s))
  .pipe(z.date())
const fields = z.strictObject({
  name: text,
  venue: text,
  category: text.toLowerCase(),
  startsAt: date.refine((d) => d.getTime() > Date.now()),
  ticketPriceMinor: integer,
  featured: z.boolean().optional()
})
const creation = fields.extend({
  eventCode: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{1,64}$/)
    .toUpperCase(),
  totalSeats: integer
})
const edits = fields
  .partial()
  .extend({ version: integer.positive() })
  .refine((data) => Object.keys(data).length > 1)
const numeric = z.string().regex(/^\d+$/).transform(Number).pipe(integer)
const filters = z
  .strictObject({
    upcoming: z.literal('true').optional(),
    q: text.optional(),
    category: text.toLowerCase().optional(),
    from: date.optional(),
    to: date.optional(),
    minPriceMinor: numeric.optional(),
    maxPriceMinor: numeric.optional(),
    sort: z.enum(['date', 'price']).default('date'),
    limit: numeric.pipe(z.number().min(1).max(100)).default(20),
    cursor: z.string().max(256).optional()
  })
  .refine(
    (f) => (!f.from || !f.to || f.from < f.to) && (f.minPriceMinor ?? 0) <= (f.maxPriceMinor ?? Infinity)
  )

function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input)
  if (!result.success) throw new BadRequestException('Invalid event data or filters')
  return result.data
}

function after(cursor: string, sort: 'date' | 'price'): Prisma.EventWhereInput {
  let data: unknown
  try {
    data = JSON.parse(Buffer.from(cursor, 'base64url').toString())
  } catch {
    throw new BadRequestException('Invalid cursor')
  }
  const { id, startsAt, ticketPriceMinor } = parse(
    z.object({
      id: z.uuid(),
      startsAt: date,
      ticketPriceMinor: integer,
      sort: z.literal(sort)
    }),
    data
  )
  return sort === 'price'
    ? { OR: [{ ticketPriceMinor: { gt: ticketPriceMinor } }, { ticketPriceMinor, id: { gt: id } }] }
    : { OR: [{ startsAt: { gt: startsAt } }, { startsAt, id: { gt: id } }] }
}

function present({ inventory, deletedAt, ...event }: Event & { inventory: EventInventory | null }) {
  if (!inventory) throw new Error('Missing event inventory')
  return { ...event, totalSeats: inventory.totalSeats, availableSeats: inventory.availableSeats }
}

@Controller('api/events')
@UseGuards(AccessGuard)
export class EventsController {
  constructor(
    private db: Database,
    private cache: CatalogCache
  ) {}

  @Post()
  @UseGuards(AdminGuard)
  async create(@Body() body: unknown) {
    const { totalSeats, ...event } = parse(creation, body)
    try {
      return present(
        await this.db.event.create({
          data: { ...event, inventory: { create: { totalSeats, availableSeats: totalSeats } } },
          include: { inventory: true }
        })
      )
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Event code already exists')
      throw error
    }
  }

  @Get(['', 'search'])
  async list(@Query() input: unknown) {
    const params = parse(filters, input)
    return this.cache.read('list:' + JSON.stringify(params), () => this.search(params))
  }

  private async search(params: z.infer<typeof filters>) {
    const { q, category, from, to, minPriceMinor, maxPriceMinor, limit, cursor, sort } = params
    const match = { contains: q?.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const }
    const lower = params.upcoming && (!from || from.getTime() < Date.now()) ? new Date() : from
    const rows = await this.db.event.findMany({
      where: {
        deletedAt: null,
        category,
        startsAt: { gte: lower, lt: to },
        ticketPriceMinor: { gte: minPriceMinor, lte: maxPriceMinor },
        OR: q ? [{ name: match }, { venue: match }, { eventCode: match }] : undefined,
        AND: cursor !== undefined ? after(cursor, sort) : undefined
      },
      orderBy: [sort === 'price' ? { ticketPriceMinor: 'asc' } : { startsAt: 'asc' }, { id: 'asc' }],
      include: { inventory: true },
      take: limit + 1
    })
    const items = rows.slice(0, limit).map(present)
    let nextCursor = null
    if (rows.length > limit) {
      const { id, startsAt, ticketPriceMinor } = items[limit - 1]
      nextCursor = Buffer.from(JSON.stringify({ sort, id, startsAt, ticketPriceMinor })).toString('base64url')
    }
    return { items, nextCursor }
  }

  @Get('bounds')
  bounds() {
    return this.cache.read('bounds', async () => {
      const result = await this.db.event.aggregate({
        where: { deletedAt: null },
        _max: { ticketPriceMinor: true }
      })
      return { maxPriceMinor: result._max.ticketPriceMinor ?? 0 }
    })
  }

  @Get(':id')
  async detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.cache.read('event:' + id, async () => {
      const event = await this.db.event.findFirst({
        where: { id, deletedAt: null },
        include: { inventory: true }
      })
      if (!event) throw new NotFoundException()
      return present(event)
    })
  }

  @Put(':id')
  @UseGuards(AdminGuard)
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { version, ...data } = parse(edits, body)
    return this.db.$transaction(async (tx) => {
      const result = await tx.event.updateMany({
        where: { id, deletedAt: null, version },
        data: { ...data, version: { increment: 1 } }
      })
      if (!result.count) {
        if (!(await tx.event.count({ where: { id, deletedAt: null } }))) throw new NotFoundException()
        throw new ConflictException(
          'Another admin edited this event. Reopen the editor to review the latest details.'
        )
      }
      return present(await tx.event.findUniqueOrThrow({ where: { id }, include: { inventory: true } }))
    })
  }

  @Delete(':id')
  @UseGuards(AdminGuard)
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.db.event.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date() }
    })
    if (!result.count) throw new NotFoundException()
  }

  @Post(':id/add-seats')
  @UseGuards(AdminGuard)
  @HttpCode(200)
  async add(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { seats } = parse(z.strictObject({ seats: integer.positive() }), body)
    return this.db.$transaction(async (tx) => {
      const [event] = await tx.$queryRaw<{ starts_at: Date }[]>`
        SELECT starts_at FROM events
        WHERE id = ${id}::uuid AND deleted_at IS NULL FOR SHARE`
      if (!event) throw new NotFoundException()
      const [inventory] = await tx.eventInventory.updateManyAndReturn({
        where: { eventId: id, totalSeats: { lte: 2147483647 - seats } },
        data: { totalSeats: { increment: seats }, availableSeats: { increment: seats } }
      })
      if (!inventory) throw new ConflictException('Seat capacity exceeded')
      await checkShowtime(tx, event.starts_at)
      return inventory
    })
  }
}
