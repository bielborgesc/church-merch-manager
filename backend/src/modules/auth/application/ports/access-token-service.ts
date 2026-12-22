export interface AccessTokenClaims {
  userId: string;
  sessionVersion: number;
}

export abstract class AccessTokenService {
  /** Lifetime in seconds, sent to the frontend as expiresIn. */
  abstract readonly lifetimeSeconds: number;

  abstract sign(claims: AccessTokenClaims): Promise<string>;

  /** Null for a token that is malformed, forged or expired. */
  abstract verify(token: string): Promise<AccessTokenClaims | null>;
}
