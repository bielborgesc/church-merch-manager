// Letters and digits that are not confused when read aloud or copied by hand (no 0/o, 1/l/i).
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** "kq7m-p3xa-wd9t": 12 random characters, easy to dictate. Generated in the browser, never stored. */
export function generatePassword(): string {
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  const characters = Array.from(bytes, (value) => ALPHABET[value % ALPHABET.length]);
  return [0, 4, 8].map((start) => characters.slice(start, start + 4).join('')).join('-');
}

export const MIN_PASSWORD_LENGTH = 10;
