import { NestFastifyApplication } from '@nestjs/platform-fastify'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import type { SchemaObject, ParameterObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface'

const text: SchemaObject = { type: 'string', minLength: 1 }
const price: SchemaObject = { type: 'integer', minimum: 0, maximum: 2147483647 }
const positive: SchemaObject = { ...price, minimum: 1 }
const date: SchemaObject = { type: 'string', format: 'date-time' }
const credentials = { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 12, maxLength: 256 } }
const event = { name: text, category: text, venue: text, startsAt: date, ticketPriceMinor: price, featured: { type: 'boolean' } }
const bodies: Record<string, Record<string, SchemaObject>> = {
  'POST /api/auth/register': { ...credentials, name: text },
  'POST /api/auth/login': credentials,
  'POST /api/events': { ...event, eventCode: { ...text, pattern: '^[a-zA-Z0-9_-]{1,64}$' }, totalSeats: price },
  'PUT /api/events/{id}': { ...event, version: positive },
  'POST /api/events/{id}/book': { ticketCount: positive, expectedUnitPriceMinor: price },
  'POST /api/events/{id}/add-seats': { seats: positive }
}
const pagination = { limit: { ...positive, maximum: 100, default: 20 }, cursor: text }
const search = { ...pagination, q: text, category: text, from: date, to: date,
  minPriceMinor: price, maxPriceMinor: price, upcoming: { type: 'string', enum: ['true'] },
  sort: { type: 'string', enum: ['date', 'price'] } }

export function exposeContract(app: NestFastifyApplication) {
  const config = new DocumentBuilder().setTitle('Stagepass').setVersion('1.0')
    .setDescription('Prices use minor units. Dates use ISO 8601. The upper date bound is exclusive. Retry an uncertain booking with the same key, count and quoted unit price.')
    .addBearerAuth().addCookieAuth('stagepass_refresh').build()
  const doc = SwaggerModule.createDocument(app, config)
  for (const [path, item] of Object.entries(doc.paths)) {
    if (!path.startsWith('/api/')) { delete doc.paths[path]; continue }
    for (const method of ['get', 'post', 'put', 'delete'] as const) {
      const op = item[method]
      if (!op) continue
      const params: ParameterObject[] = []
      op.parameters = params
      const authPost = path.startsWith('/api/auth/') && method === 'post'
      op.security = authPost ? [] : [{ bearer: [] }]
      if (path.endsWith('/refresh') || path.endsWith('/logout')) op.security = [{ cookie: [] }]
      if (authPost && !path.endsWith('/register')) {
        for (const name of ['Origin','X-Stagepass'])
          params.push({ name, in: 'header', required: true, schema: name === 'Origin' ? text : { ...text, enum: ['1'] } })
      }
      if (path.endsWith('/refresh')) params.push({ name: 'X-Stagepass-User', in: 'header', schema: { type: 'string', format: 'uuid' } })
      if (path.includes('{id}')) params.push({ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } })
      if (path.endsWith('/book')) params.push({ name: 'Idempotency-Key', in: 'header', required: true, schema: { ...text, maxLength: 128 } })
      if (path.endsWith('/summary') || path.endsWith('/admin') ||
          (path.startsWith('/api/events') && method !== 'get' && !path.endsWith('/book'))) op.description = 'Administrator only.'
      const filters: Record<string, SchemaObject> = path === '/api/bookings/me'
        ? { ...pagination, status: { type: 'string', enum: ['CONFIRMED','CANCELLED'] } }
        : method === 'get' && ['/api/events','/api/events/search'].includes(path) ? search : {}
      for (const [name, schema] of Object.entries(filters)) params.push({ name, in: 'query', schema })
      const properties = bodies[method.toUpperCase() + ' ' + path]
      if (properties) {
        const required = method === 'put' ? ['version'] : Object.keys(properties).filter(k => k !== 'featured')
        op.requestBody = { required: true, content: { 'application/json': { schema: {
          type: 'object', properties, required, additionalProperties: false, minProperties: method === 'put' ? 2 : 1
        } } } }
      } else delete op.requestBody
      op.responses.default = { description: 'Request error', content: { 'application/json': { schema: {
        type: 'object', properties: { error: { type: 'object', required: ['code','message','requestId'],
          properties: { code: text, message: text, requestId: text, unitPriceMinor: price } } }
      } } } }
    }
  }
  app.getHttpAdapter().get('/api/openapi.json', (_req, reply) => reply.send(doc))
}
