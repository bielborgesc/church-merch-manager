/**
 * Phones are stored with digits only, DDD + number (RN-04).
 * A pasted "+55 (11) 9…" drops the country code. Without the "+", only 12 or 13 digits
 * starting with 55 are read as country code: 55 alone is also a DDD.
 */
export function phoneDigits(text: string): string {
  const digits = text.replace(/\D/g, '');
  const hasCountryCode = text.trim().startsWith('+55') || ((digits.length === 12 || digits.length === 13) && digits.startsWith('55'));
  return hasCountryCode ? digits.slice(2) : digits;
}

export function isValidPhone(digits: string): boolean {
  return digits.length === 10 || digits.length === 11;
}

/** "11999001234" → "(11) 99900-1234". */
export function formatPhone(digits: string | null): string {
  if (!digits) return '';
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return digits;
}
