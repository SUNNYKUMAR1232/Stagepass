import { BadRequestException } from '@nestjs/common'
import { z } from 'zod'
const text = z.string().trim().min(1).max(200)
const imageUrl = z
  .string()
  .max(600_000)
  .refine((value) => value.startsWith('data:image/'), 'Invalid image')
  .optional()
export const integer = z.int32().nonnegative()
export const date = z.iso
  .datetime({ offset: true })
  .transform((s) => new Date(s))
  .pipe(z.date())
const fields = z.strictObject({
  name: text,
  venue: text,
  category: text.toLowerCase(),
  imageUrl,
  startsAt: date.refine((d) => d.getTime() > Date.now()),
  ticketPriceMinor: integer,
  featured: z.boolean().optional()
})
export const creation = fields.extend({
  eventCode: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{1,64}$/)
    .toUpperCase(),
  totalSeats: integer
})
export const edits = fields
  .partial()
  .extend({ version: integer.positive() })
  .refine((data) => Object.keys(data).length > 1)
const numeric = z.string().regex(/^\d+$/).transform(Number).pipe(integer)
export const filters = z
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

export function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input)
  if (!result.success) throw new BadRequestException('Invalid event data or filters')
  return result.data
}
