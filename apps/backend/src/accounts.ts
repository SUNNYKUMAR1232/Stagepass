import { z } from 'zod'
import { hash, argon2id } from 'argon2'
import { PrismaClient, Role } from '@prisma/client'

export const credentials = z.strictObject({
  email: z.string().trim().max(254).toLowerCase().pipe(z.email()),
  password: z.string().min(12).max(256)
})
export const registration = credentials.extend({ name: z.string().trim().min(1).max(100) })
export const profile = { id: true, email: true, name: true, role: true }

export async function createAccount(db: PrismaClient, input: unknown, role: Role = 'USER') {
  const { name, email, password } = registration.parse(input)
  const passwordHash = await hash(password, { type: argon2id })
  return db.user.create({ data: { name, email, passwordHash, role }, select: profile })
}
