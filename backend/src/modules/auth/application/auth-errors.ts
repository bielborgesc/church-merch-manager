import { DomainError } from '../../../shared/domain/domain-error.js';

export const invalidCredentials = () => new DomainError('unauthenticated', 'INVALID_CREDENTIALS', 'E-mail ou senha não conferem.');

export const sessionExpired = () => new DomainError('unauthenticated', 'SESSION_EXPIRED', 'Sua sessão terminou. Entre de novo.');

export const tooManyAttempts = () =>
  new DomainError('rate_limited', 'TOO_MANY_ATTEMPTS', 'Muitas tentativas. Espere alguns minutos e tente de novo.');

export const unauthenticated = () => new DomainError('unauthenticated', 'UNAUTHENTICATED', 'Sua sessão terminou. Entre de novo.');

/**
 * Lost a race with another tab that refreshed the same token a moment ago. Same
 * answer as an expired session, but the cookie is kept: it already holds the
 * winner's new token, and the front can simply try again.
 */
export class RefreshRaceError extends DomainError {
  constructor() {
    super('unauthenticated', 'SESSION_EXPIRED', 'Sua sessão terminou. Entre de novo.');
  }
}
