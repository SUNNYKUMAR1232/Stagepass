import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common'
import { Event, EventInventory, Prisma } from '@prisma/client'
import { z } from 'zod'
import { checkShowtime, Database } from './database'
import { creation, edits, filters, date, integer, parse } from './event-input'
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

@Injectable()
export class EventRepository {
  constructor(private db: Database) {}

  async create(input: z.infer<typeof creation>) {
    const { totalSeats, ...event } = input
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
  async search(params: z.infer<typeof filters>) {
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

  async bounds() {
    const result = await this.db.event.aggregate({
      where: { deletedAt: null },
      _max: { ticketPriceMinor: true }
    })
    return { maxPriceMinor: result._max.ticketPriceMinor ?? 0 }
  }

  async detail(id: string) {
    const event = await this.db.event.findFirst({
      where: { id, deletedAt: null },
      include: { inventory: true }
    })
    if (!event) throw new NotFoundException()
    return present(event)
  }

  async update(id: string, input: z.infer<typeof edits>) {
    const { version, ...data } = input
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

  async remove(id: string) {
    const result = await this.db.event.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date() }
    })
    if (!result.count) throw new NotFoundException()
  }

  async add(id: string, seats: number) {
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
