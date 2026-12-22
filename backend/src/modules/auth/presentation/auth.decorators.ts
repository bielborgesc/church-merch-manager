import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { Permission } from '../domain/permissions.js';
import type { User } from '../domain/user.js';

export const IS_PUBLIC = 'merchly:public';
export const REQUIRED_PERMISSION = 'merchly:permission';

/** No token needed (login, refresh, logout, logo files). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** The role of the user must have this permission (RN-31). */
export const Requires = (permission: Permission) => SetMetadata(REQUIRED_PERMISSION, permission);

export interface AuthenticatedRequest extends Request {
  user?: User;
}

/** The user the guard resolved from the token. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): User => {
  const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
  if (!user) throw new Error('CurrentUser used on a public route');
  return user;
});
