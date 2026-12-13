import { createApp } from './app'

async function start() {
  if (!process.env.DATABASE_URL || !process.env.APP_ORIGIN || (process.env.JWT_SECRET?.length ?? 0) < 32)
    throw new Error('Set DATABASE_URL, APP_ORIGIN and a JWT_SECRET of at least 32 characters')
  const origin = new URL(process.env.APP_ORIGIN)
  if (
    origin.origin !== process.env.APP_ORIGIN ||
    (process.env.NODE_ENV === 'production' && origin.protocol !== 'https:')
  )
    throw new Error('APP_ORIGIN must be an exact origin with HTTPS in production')
  const app = await createApp({ serveWeb: process.env.SERVE_WEB === '1' })
  app.enableShutdownHooks()
  await app.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1')
}
void start()
