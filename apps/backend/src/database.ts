import { Injectable } from '@nestjs/common'
import { Prisma, PrismaClient } from '@prisma/client'
import { ConflictException } from '@nestjs/common'

// Call after the inventory write. CURRENT_TIMESTAMP would ignore time spent waiting for locks.
export async function checkShowtime(tx: Prisma.TransactionClient, startsAt: Date) {
  const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`
  if (startsAt <= clock.now) throw new ConflictException('Event already started')
  return clock.now
}

@Injectable()
export class Database extends PrismaClient {
  async onModuleDestroy() {
    await this.$disconnect()
  }
}
