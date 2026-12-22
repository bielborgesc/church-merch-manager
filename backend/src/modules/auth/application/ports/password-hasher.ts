export abstract class PasswordHasher {
  abstract hash(password: string): Promise<string>;

  abstract verify(hash: string, password: string): Promise<boolean>;

  /** Spends the time of a real check, so an unknown e-mail answers as slowly as a known one. */
  abstract verifyNothing(password: string): Promise<void>;
}
