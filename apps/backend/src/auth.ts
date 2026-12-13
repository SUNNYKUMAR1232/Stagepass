import {
  BadRequestException,
  Body,
  CanActivate,
  ConflictException,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards
} from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { Prisma, User } from '@prisma/client'
import { FastifyReply, FastifyRequest } from 'fastify'
import { createHash, randomBytes } from 'node:crypto'
import { hash, verify } from 'argon2'
import { z, ZodError } from 'zod'
import { Database } from './database'
import { createAccount, credentials } from './accounts'

type Request = FastifyRequest & { user: Omit<User, 'passwordHash' | 'createdAt'> }
const jwt = new JwtService()
const issuer = 'stagepass'
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const token = () => randomBytes(32).toString('base64url')
const cookie = 'stagepass_refresh'
const options = { path: '/api/auth', httpOnly: true, secure: true, sameSite: 'strict' as const }
const lifetime = 7 * 86400
function secret() {
  const key = process.env.JWT_SECRET
  if (!key || key.length < 32) throw new Error('JWT_SECRET requires at least 32 characters')
  return key
}

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private db: Database) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<Request>()
    const bearer = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')
    if (!bearer) throw new UnauthorizedException()
    let claims
    try {
      claims = jwt.verify(bearer[1], { secret: secret(), issuer, algorithms: ['HS256'] })
    } catch {
      throw new UnauthorizedException()
    }
    if (!claims.sub || !claims.sid) throw new UnauthorizedException()
    // Resolve the live role and session in a single indexed round trip.
    const [user] = await this.db.$queryRaw<Request['user'][]>`
      SELECT u.id, u.email, u.name, u.role
      FROM refresh_tokens s JOIN users u ON u.id = s."userId"
      WHERE s.id = ${claims.sid}::uuid AND u.id = ${claims.sub}::uuid
        AND s."expiresAt" > CURRENT_TIMESTAMP`
    if (!user) throw new UnauthorizedException()
    req.user = user
    return true
  }
}

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    return ctx.switchToHttp().getRequest<Request>().user?.role === 'ADMIN'
  }
}

function checkOrigin(req: FastifyRequest) {
  if (
    !process.env.APP_ORIGIN ||
    req.headers.origin !== process.env.APP_ORIGIN ||
    req.headers['x-stagepass'] !== '1'
  )
    throw new ForbiddenException()
}

@Controller('api/auth')
export class AuthController {
  private dummy = hash(token())
  constructor(private db: Database) {}

  @Post('register')
  async register(@Body() body: unknown) {
    try {
      return await createAccount(this.db, body)
    } catch (error) {
      if (error instanceof ZodError) throw new BadRequestException('Invalid registration details')
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Email already registered')
      throw error
    }
  }

  private issue(reply: FastifyReply, value: string, session: { id: string; userId: string }) {
    const accessToken = jwt.sign(
      { sid: session.id },
      {
        secret: secret(),
        issuer,
        subject: session.userId,
        expiresIn: '10m',
        algorithm: 'HS256'
      }
    )
    reply.header('Cache-Control', 'no-store')
    reply.setCookie(cookie, value, { ...options, maxAge: lifetime })
    return { accessToken }
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ) {
    checkOrigin(req)
    const parsed = credentials.safeParse(body)
    if (!parsed.success) throw new UnauthorizedException()
    const { email, password } = parsed.data
    const user = await this.db.user.findUnique({ where: { email } })
    if (!(await verify(user?.passwordHash ?? (await this.dummy), password)) || !user)
      throw new UnauthorizedException()
    secret()
    const value = token()
    const session = await this.db.session.create({
      data: {
        userId: user.id,
        digest: digest(value),
        expiresAt: new Date(Date.now() + lifetime * 1000)
      }
    })
    return this.issue(reply, value, session)
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    checkOrigin(req)
    const old = req.cookies[cookie]
    if (!old) throw new UnauthorizedException()
    const account = req.headers['x-stagepass-user']
    if (account !== undefined && !z.uuid().safeParse(account).success) throw new UnauthorizedException()
    secret()
    const value = token()
    const [session] = await this.db.session.updateManyAndReturn({
      where: { digest: digest(old), userId: account as string | undefined, expiresAt: { gt: new Date() } },
      data: { digest: digest(value), expiresAt: new Date(Date.now() + lifetime * 1000) }
    })
    if (!session) throw new UnauthorizedException()
    return this.issue(reply, value, session)
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    checkOrigin(req)
    const value = req.cookies[cookie]
    if (value) await this.db.session.deleteMany({ where: { digest: digest(value) } })
    reply.clearCookie(cookie, options)
  }

  @Get('me')
  @UseGuards(AccessGuard)
  me(@Req() req: Request) {
    return req.user
  }

  @Get('admin')
  @UseGuards(AccessGuard, AdminGuard)
  admin() {
    return { role: 'ADMIN' }
  }
}
