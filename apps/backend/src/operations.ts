import { Controller, Get, Header, Headers, Injectable, UnauthorizedException } from '@nestjs/common'
import { timingSafeEqual } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'

@Injectable()
export class CatalogCache {
  private entries = new Map<string, { expires: number; result: Promise<unknown> }>()
  hits = 0
  misses = 0

  read<T>(key: string, load: () => Promise<T>): Promise<T> {
    const entry = this.entries.get(key)
    if (entry && entry.expires > Date.now()) {
      this.hits++
      return entry.result as Promise<T>
    }
    this.misses++
    this.entries.delete(key)
    if (this.entries.size >= 128) this.entries.delete(this.entries.keys().next().value!)
    const result = load().catch((error) => {
      if (this.entries.get(key)?.result === result) this.entries.delete(key)
      throw error
    })
    this.entries.set(key, { expires: Date.now() + 2000, result })
    return result
  }

  clear() {
    this.entries.clear()
  }
}

export function bucket(req: FastifyRequest) {
  const path = req.routeOptions.url ?? ''
  if (req.method === 'POST' && path.startsWith('/api/auth/')) return 'auth'
  if (req.method === 'GET' || req.method === 'HEAD') return 'read'
  return 'write'
}

@Injectable()
export class Telemetry {
  private counters = new Map<string, number>()

  private increment(name: string, value = 1) {
    this.counters.set(name, (this.counters.get(name) ?? 0) + value)
  }

  attach(server: FastifyInstance, cache: CatalogCache) {
    const codes: Record<number, string> = {
      400: 'INVALID_REQUEST',
      401: 'UNAUTHENTICATED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      413: 'PAYLOAD_TOO_LARGE',
      415: 'UNSUPPORTED_MEDIA_TYPE',
      429: 'RATE_LIMITED',
      500: 'INTERNAL_ERROR',
      503: 'SERVICE_UNAVAILABLE'
    }
    server.addHook('preSerialization', async (req, reply, payload) => {
      const status = reply.statusCode
      if (status < 400) return payload
      const body = payload as { code?: string; message?: string; unitPriceMinor?: number }
      const priceChanged = body.code === 'PRICE_CHANGED'
      return {
        error: {
          code:
            priceChanged ||
            body.code === 'INSUFFICIENT_SEATS' ||
            body.code === 'EVENT_STARTED' ||
            body.code === 'KEY_REUSED'
              ? body.code
              : (codes[status] ?? 'REQUEST_FAILED'),
          message: status >= 500 ? 'Service unavailable' : (body.message ?? 'Request failed'),
          requestId: req.id,
          ...(priceChanged ? { unitPriceMinor: body.unitPriceMinor } : {})
        }
      }
    })
    server.addHook('onSend', async (req, reply, payload) => {
      reply
        .header('X-Request-Id', req.id)
        .header('X-Content-Type-Options', 'nosniff')
        .header('X-Frame-Options', 'DENY')
        .header('Referrer-Policy', 'no-referrer')
        .header(
          'Content-Security-Policy',
          req.routeOptions.url === '/' && reply.statusCode === 200
            ? "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
            : "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
        )
        .header('Cache-Control', 'no-store')
      if (reply.statusCode < 300 && bucket(req) === 'write') cache.clear()
      return payload
    })
    server.addHook('onResponse', async (req, reply) => {
      const route = req.routeOptions.url ?? 'unmatched'
      const status = reply.statusCode
      const ms = reply.elapsedTime
      const labels = 'route="' + route + '",method="' + req.method + '"'
      this.increment('stagepass_http_requests_total{' + labels + ',status="' + status + '"}')
      this.increment('stagepass_http_duration_seconds_sum{' + labels + '}', ms / 1000)
      this.increment('stagepass_http_duration_seconds_count{' + labels + '}')
      for (const limit of [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, Infinity]) {
        this.increment(
          'stagepass_http_duration_seconds_bucket{' +
            labels +
            ',le="' +
            (limit === Infinity ? '+Inf' : limit) +
            '"}',
          ms <= limit * 1000 ? 1 : 0
        )
      }
      if (process.env.NODE_ENV !== 'test') {
        const user = (req as FastifyRequest & { user?: { id: string } }).user
        const params = req.params as { id?: string } | undefined
        console.log(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            requestId: req.id,
            route,
            method: req.method,
            status,
            durationMs: Math.round(ms * 100) / 100,
            actorId: user?.id,
            resourceId: status < 300 ? params?.id : undefined
          })
        )
      }
    })
  }

  render(cache: CatalogCache) {
    return [
      ...Array.from(this.counters, ([name, value]) => name + ' ' + value),
      'stagepass_catalog_hits_total ' + cache.hits,
      'stagepass_catalog_misses_total ' + cache.misses,
      'stagepass_resident_memory_bytes ' + process.memoryUsage().rss,
      ''
    ].join('\n')
  }
}

@Controller('metrics')
export class MetricsController {
  constructor(
    private telemetry: Telemetry,
    private cache: CatalogCache
  ) {}

  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  metrics(@Headers('authorization') authorization?: string) {
    const secret = process.env.METRICS_TOKEN
    const expected = Buffer.from('Bearer ' + secret)
    const provided = Buffer.from(authorization ?? '')
    if (
      !secret ||
      secret.length < 32 ||
      expected.length !== provided.length ||
      !timingSafeEqual(expected, provided)
    )
      throw new UnauthorizedException()
    return this.telemetry.render(this.cache)
  }
}
