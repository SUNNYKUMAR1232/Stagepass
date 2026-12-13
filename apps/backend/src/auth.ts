import {
  Body,
  CanActivate,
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
import { FastifyReply, FastifyRequest } from 'fastify'
import { randomBytes } from 'node:crypto'
import { hash, verify } from 'argon2'
import { z } from 'zod'
import { SessionStore, lifetime, Profile } from './session-store'
import { credentials } from './accounts'

type Request = FastifyRequest & { user: Profile }
const jwt = new JwtService()
const issuer = 'stagepass'
const token = () => randomBytes(32).toString('base64url')
const cookie = 'stagepass_refresh'
const options = { path: '/api/auth', httpOnly: true, secure: true, sameSite: 'strict' as const }
function secret() {
  const key = process.env.JWT_SECRET
  if (!key || key.length < 32) throw new Error('JWT_SECRET requires at least 32 characters')
  return key
}

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private sessions: SessionStore) {}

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
    const user = await this.sessions.profile(claims.sid, claims.sub)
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
  constructor(private sessions: SessionStore) {}

  @Post('register')
  async register(@Body() body: unknown) {
    return this.sessions.register(body)
  }

  private issue(reply: FastifyReply, value: string, sessionId: string, user: Profile) {
    const accessToken = jwt.sign(
      { sid: sessionId },
      {
        secret: secret(),
        issuer,
        subject: user.id,
        expiresIn: '10m',
        algorithm: 'HS256'
      }
    )
    reply.header('Cache-Control', 'no-store')
    reply.setCookie(cookie, value, { ...options, maxAge: lifetime })
    return { accessToken, user: { id: user.id, name: user.name, email: user.email, role: user.role } }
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
    const user = await this.sessions.findAccount(email)
    if (!(await verify(user?.passwordHash ?? (await this.dummy), password)) || !user)
      throw new UnauthorizedException()
    secret()
    const value = token()
    const session = await this.sessions.start(user.id, value)
    return this.issue(reply, value, session.id, user)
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
    const session = await this.sessions.rotate(old, value, account as string | undefined)
    if (!session) throw new UnauthorizedException()
    return this.issue(reply, value, session.sessionId, session)
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    checkOrigin(req)
    const value = req.cookies[cookie]
    if (value) await this.sessions.end(value)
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
