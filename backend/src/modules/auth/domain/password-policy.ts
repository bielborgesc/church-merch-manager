export const MIN_PASSWORD_LENGTH = 10;
/** Argon2 hashes any length, but a huge password only costs CPU. */
export const MAX_PASSWORD_LENGTH = 128;

export const PASSWORD_LENGTH_MESSAGE = `A senha precisa ter de ${MIN_PASSWORD_LENGTH} a ${MAX_PASSWORD_LENGTH} caracteres.`;

export function isAcceptablePassword(password: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH;
}
