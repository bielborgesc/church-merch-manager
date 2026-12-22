import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { jwtVerify, SignJWT } from 'jose';
import type { Environment } from '../../../config/environment.js';
import { AccessTokenService, type AccessTokenClaims } from '../application/ports/access-token-service.js';

const ALGORITHM = 'HS256';
const ISSUER = 'merchly';
const AUDIENCE = 'merchly-api';
/** Contract, section 2: 15 minutes. */
const LIFETIME_SECONDS = 15 * 60;

@Injectable()
export class JoseAccessTokenService extends AccessTokenService {
  readonly lifetimeSeconds = LIFETIME_SECONDS;
  private readonly key: Uint8Array;

  constructor(config: ConfigService<Environment, true>) {
    super();
    this.key = new TextEncoder().encode(config.get('JWT_SECRET', { infer: true }));
  }

  sign({ userId, sessionVersion }: AccessTokenClaims): Promise<string> {
    return new SignJWT({ ver: sessionVersion })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${LIFETIME_SECONDS}s`)
      .sign(this.key);
  }

  async verify(token: string): Promise<AccessTokenClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: [ALGORITHM], issuer: ISSUER, audience: AUDIENCE });
      if (typeof payload.sub !== 'string' || typeof payload['ver'] !== 'number') return null;
      return { userId: payload.sub, sessionVersion: payload['ver'] };
    } catch {
      return null;
    }
  }
}
