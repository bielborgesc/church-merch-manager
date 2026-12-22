import { Injectable } from '@nestjs/common';
import type { User } from '../domain/user.js';
import { unauthenticated } from './auth-errors.js';
import { AccessTokenService } from './ports/access-token-service.js';
import { UserRepository } from './ports/user-repository.js';

/** Resolves the bearer token of a request into its user. */
@Injectable()
export class AuthenticateUseCase {
  constructor(
    private readonly accessTokens: AccessTokenService,
    private readonly users: UserRepository,
  ) {}

  async execute(token: string | undefined): Promise<User> {
    if (!token) throw unauthenticated();
    const claims = await this.accessTokens.verify(token);
    if (!claims) throw unauthenticated();
    // Read the user on every request: a role change applies at once, and a new
    // password or a deactivation (new session version) ends older tokens.
    const user = await this.users.findById(claims.userId);
    if (!user?.active || user.sessionVersion !== claims.sessionVersion) throw unauthenticated();
    return user;
  }
}
