const NUL = '\u0000';
const MAX_DEPTH = 10;

/**
 * Paths of every string holding a NUL character. PostgreSQL refuses NUL in text, so
 * without this check such input became a 500; it is never legitimate in a form.
 */
export function findNullCharacters(value: unknown, path: string[] = [], depth = 0): string[] {
  if (typeof value === 'string') return value.includes(NUL) ? [path.join('.') || 'body'] : [];
  if (depth >= MAX_DEPTH || value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => findNullCharacters(child, [...path, key], depth + 1));
}
