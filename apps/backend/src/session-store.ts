import { Injectable, BadRequestException, ConflictException } from '@nestjs/common'
import { Prisma, User } from '@prisma/client'
import { ZodError } from 'zod'
import { Database } from './database'
import { createAccount } from './accounts'
import { createHash } from 'node:crypto'
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
export const lifetime = 7 * 86400
export type Profile = Omit<User, 'passwordHash' | 'createdAt'>
@Injectable()
export class SessionStore {
  constructor(private db: Database) {}
  async register(body: unknown) {
    try {
      return await createAccount(this.db, body)
    } catch (error) {
      if (error instanceof ZodError) throw new BadRequestException('Invalid registration details')
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Email already registered')
      throw error
    }
  }
  findAccount(email: string) {
    return this.db.user.findUnique({ where: { email } })
  }
  async profile(sid: string, sub: string) {
    const [user] = await this.db.$queryRaw<Profile[]>`
      SELECT u.id, u.email, u.name, u.role
      FROM refresh_tokens s JOIN users u ON u.id = s."userId"
      WHERE s.id = ${sid}::uuid AND u.id = ${sub}::uuid
        AND s."expiresAt" > CURRENT_TIMESTAMP`

    return user
  }
  async start(userId: string, value: string) {
    const session = await this.db.session.create({
      data: {
        userId,
        digest: digest(value),
        expiresAt: new Date(Date.now() + lifetime * 1000)
      }
    })

    return session
  }
  async rotate(old: string, value: string, account?: string) {
    // Rotate once and read the current profile in the same database round trip.
    const [session] = await this.db.$queryRaw<(Profile & { sessionId: string })[]>`
      UPDATE refresh_tokens AS s
      SET digest = ${digest(value)}, "expiresAt" = ${new Date(Date.now() + lifetime * 1000)}
      FROM users AS u
      WHERE s.digest = ${digest(old)} AND s."expiresAt" > CURRENT_TIMESTAMP
        AND s."userId" = u.id AND u.id = COALESCE(${account ?? null}::uuid, u.id)
      RETURNING s.id AS "sessionId", u.id, u.email, u.name, u.role`

    return session
  }
  async end(value: string) {
    await this.db.session.deleteMany({ where: { digest: digest(value) } })
  }
}
