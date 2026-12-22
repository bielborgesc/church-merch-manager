/** Lowercase without accents, so "Joao" finds "João". */
export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

/** "1 peça" / "3 peças". */
export function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

const LOWERCASE_PARTICLES = new Set(['da', 'das', 'de', 'do', 'dos', 'e']);

/**
 * "ana beatriz de lima" → "Ana Beatriz de Lima": many people type names all in lowercase.
 * A name with any capital letter was typed on purpose ("D'Ângelo", "McArthur") and stays as typed.
 */
export function capitalizeName(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean !== clean.toLocaleLowerCase('pt-BR')) return clean;
  return clean
    .split(' ')
    .map((word, index) => (index > 0 && LOWERCASE_PARTICLES.has(word) ? word : capitalizeParts(word)))
    .join(' ');
}

/** "ana-maria" → "Ana-Maria", "d'ângelo" → "D'Ângelo". */
function capitalizeParts(word: string): string {
  return word.replace(/(^|[-'’])(\p{L})/gu, (_match, separator: string, letter: string) => separator + letter.toLocaleUpperCase('pt-BR'));
}
