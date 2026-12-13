import { Injectable } from '@nestjs/common'
import { Prisma, PrismaClient } from '@prisma/client'
import { ConflictException } from '@nestjs/common'

// Call after the inventory write. CURRENT_TIMESTAMP would ignore time spent waiting for locks.
export async function checkShowtime(tx: Prisma.TransactionClient, startsAt: Date) {
  const now = await databaseTime(tx)
  if (startsAt <= now) throw new ConflictException('Event already started')
}

export async function databaseTime(tx: Prisma.TransactionClient) {
  const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`
  return clock.now
}

@Injectable()
export class Database extends PrismaClient {
  async onModuleDestroy() {
    await this.$disconnect()
  }
}
