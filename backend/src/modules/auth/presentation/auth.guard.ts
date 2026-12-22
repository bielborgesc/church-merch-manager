import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { forbidden } from '../../../shared/domain/domain-error.js';
import { AuthenticateUseCase } from '../application/authenticate.use-case.js';
import { can, type Permission } from '../domain/permissions.js';
import { IS_PUBLIC, REQUIRED_PERMISSION, type AuthenticatedRequest } from './auth.decorators.js';

const BEARER = /^Bearer (\S+)$/;

/** Global guard: every route needs a valid token unless marked @Public. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authenticate: AuthenticateUseCase,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = BEARER.exec(request.get('authorization') ?? '')?.[1];
    const user = await this.authenticate.execute(token);
    request.user = user;

    const permission = this.reflector.getAllAndOverride<Permission | undefined>(REQUIRED_PERMISSION, targets);
    if (permission && !can(user.role, permission)) throw forbidden();
    return true;
  }
}
