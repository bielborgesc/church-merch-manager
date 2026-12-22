import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ZodPipe } from '../../../shared/http/zod-body.pipe.js';
import { RefreshRaceError } from '../application/auth-errors.js';
import { LoginUseCase } from '../application/login.use-case.js';
import { LogoutUseCase } from '../application/logout.use-case.js';
import { RefreshSessionUseCase } from '../application/refresh-session.use-case.js';
import type { IssuedSession } from '../application/session-issuer.js';
import { MAX_PASSWORD_LENGTH } from '../domain/password-policy.js';
import type { User } from '../domain/user.js';
import { clearRefreshCookie, readRefreshCookie, writeRefreshCookie } from './auth-cookie.js';
import { CurrentUser, Public } from './auth.decorators.js';
import { toUserView, type UserView } from './user.view.js';

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email({ error: 'Digite um e-mail válido.' }).max(254)),
  password: z.string().min(1, 'Digite a senha.').max(MAX_PASSWORD_LENGTH, 'Senha longa demais.'),
});

interface SessionView {
  accessToken: string;
  expiresIn: number;
  user: UserView;
}

@Controller()
export class AuthController {
  constructor(
    private readonly login: LoginUseCase,
    private readonly refresh: RefreshSessionUseCase,
    private readonly logout: LogoutUseCase,
  ) {}

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  async signIn(
    @Body(new ZodPipe(loginSchema)) body: z.infer<typeof loginSchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionView> {
    const session = await this.login.execute({ ...body, clientIp: request.ip ?? 'unknown' });
    return respondWithSession(session, response);
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(200)
  async renew(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<SessionView> {
    try {
      const session = await this.refresh.execute(readRefreshCookie(request));
      return respondWithSession(session, response);
    } catch (error) {
      // Clear only a cookie that is really dead (revoked, unknown, expired): after a
      // race it already holds the other tab's fresh token.
      if (!(error instanceof RefreshRaceError)) clearRefreshCookie(response);
      throw error;
    }
  }

  @Public()
  @Post('auth/logout')
  @HttpCode(204)
  async signOut(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    await this.logout.execute(readRefreshCookie(request));
    clearRefreshCookie(response);
  }

  @Get('me')
  me(@CurrentUser() user: User): UserView {
    return toUserView(user);
  }
}

function respondWithSession(session: IssuedSession, response: Response): SessionView {
  writeRefreshCookie(response, session.refreshToken);
  return { accessToken: session.accessToken, expiresIn: session.expiresIn, user: toUserView(session.user) };
}
