import { collapseSpaces, digitsOnly, normalizeForSearch } from '../../../shared/domain/text.js';

export const MIN_NAME_LETTERS = 3;
export const MAX_NAME_LENGTH = 80;
export const NAME_MESSAGE = 'Escreva o nome completo.';
export const PHONE_MESSAGE = 'Telefone precisa ter DDD e 10 ou 11 dígitos.';

export interface PersonOrderRef {
  id: string;
  batchId: string;
}

/** Someone who orders and pays. `orders` are the ones in the active campaign. */
export interface Person {
  id: string;
  name: string;
  phone: string | null;
  orders: PersonOrderRef[];
}

export function cleanName(raw: string): string {
  return collapseSpaces(raw);
}

export function isValidName(name: string): boolean {
  return nameProblem(name) === null;
}

/** What is wrong with a name, in the words the screen shows; null when it is fine. */
export function nameProblem(name: string, fullNameMessage = NAME_MESSAGE): string | null {
  if (name.length > MAX_NAME_LENGTH) return `Use no máximo ${MAX_NAME_LENGTH} caracteres.`;
  const letters = name.match(/\p{L}/gu)?.length ?? 0;
  return letters >= MIN_NAME_LETTERS ? null : fullNameMessage;
}

/** Brazil's country code, typed as +55 or 55 before the area code. */
const WITH_COUNTRY_CODE = /^55(\d{10,11})$/;

/**
 * RN-04: area code and number, digits only. Blank means no phone (null). The
 * country code is dropped (+55 00 99999-9999). Text without digits gives "", which
 * the validation refuses instead of storing no phone in silence.
 */
export function cleanPhone(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const digits = digitsOnly(raw);
  return WITH_COUNTRY_CODE.exec(digits)?.[1] ?? digits;
}

export function isValidPhone(phone: string): boolean {
  return phone.length === 10 || phone.length === 11;
}

/** What the search and the duplicate check compare. */
export function searchKey(name: string): string {
  return normalizeForSearch(name);
}
