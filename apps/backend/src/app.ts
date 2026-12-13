import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { SessionStore } from './session-store'
import { EventRepository } from './event-repository'
import 'reflect-metadata'
import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify'
import { Database } from './database'
import { EventsController } from './events'
import { BookingsController, BookingQueries } from './bookings'
import { BookingService } from './booking/use-cases'
import { PrismaTransactions } from './booking/prisma-transactions'
import { AuthController, AccessGuard, AdminGuard } from './auth'
import cookie from '@fastify/cookie'
import compress from '@fastify/compress'
import rateLimit from '@fastify/rate-limit'
import { randomUUID } from 'node:crypto'
import { exposeContract } from './openapi'
import { bucket, CatalogCache, MetricsController, Telemetry } from './operations'
export { Database }

@Controller('health')
class HealthController {
  constructor(private readonly db: Database) {}

  @Get('live')
  live() {
    return { status: 'ok' }
  }

  @Get('ready')
  async ready() {
    try {
      await this.db.$queryRaw`SELECT id FROM bookings LIMIT 1`
      return { status: 'ready' }
    } catch {
      throw new ServiceUnavailableException('Database unavailable')
    }
  }
}

@Module({
  controllers: [HealthController, AuthController, EventsController, BookingsController, MetricsController],
  providers: [
    Database,
    SessionStore,
    EventRepository,
    AccessGuard,
    AdminGuard,
    BookingQueries,
    CatalogCache,
    Telemetry,
    {
      provide: BookingService,
      inject: [Database],
      useFactory: (db: Database) => new BookingService(new PrismaTransactions(db))
    }
  ]
})
class AppModule {}

export async function createApp({ serveWeb = false } = {}) {
  const adapter = new FastifyAdapter({
    // The event image is compressed in the browser, but base64 adds overhead.
    // Keep the transport ceiling above the client/schema caps so valid uploads
    // are not rejected before validation runs.
    bodyLimit: 2_000_000,
    requestTimeout: 15000,
    genReqId: () => randomUUID(),
    trustProxy:
      process.env.TRUSTED_PROXY === 'web-hop'
        ? (_address, hop) => hop === 0
        : process.env.TRUSTED_PROXY || false
  })
  const server = adapter.getInstance()
  server.register(cookie)
  server.register(compress, {
    global: true,
    threshold: 1024,
    encodings: ['br', 'gzip', 'deflate']
  })
  server.register(rateLimit, {
    timeWindow: '1 minute',
    keyGenerator: (req) => bucket(req) + ':' + req.ip,
    max: (req) => ({ auth: 30, read: 600, write: 180 })[bucket(req)],
    allowList: (req) => req.routeOptions.url?.startsWith('/health/') ?? false
  })
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter, {
    logger: process.env.NODE_ENV === 'test' ? false : undefined
  })
  app.get(Telemetry).attach(server, app.get(CatalogCache))
  if (serveWeb) {
    const root = resolve(__dirname, '../../frontend/dist')
    const page = readFileSync(resolve(root, 'index.html'))
    server.get('/', async (_req, reply) => reply.type('text/html; charset=utf-8').send(page))
    for (const file of readdirSync(resolve(root, 'assets'))) {
      if (!/^[a-zA-Z0-9_-]+\.(js|css)$/.test(file)) continue
      const data = readFileSync(resolve(root, 'assets', file))
      const type = file.endsWith('.js') ? 'text/javascript' : 'text/css'
      server.get('/assets/' + file, async (_req, reply) => reply.type(type).send(data))
    }
  }
  exposeContract(app)
  return app
}
