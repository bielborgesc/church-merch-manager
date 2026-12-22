/** Lowercase without accents and with single spaces, so "  JOÃO  silva" matches "joao silva". */
export function normalizeForSearch(text: string): string {
  return collapseSpaces(text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase());
}

export function collapseSpaces(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Trimmed text, or null when nothing is left. */
export function optionalText(text: string | null | undefined): string | null {
  const trimmed = text?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

export function digitsOnly(text: string): string {
  return text.replace(/\D/g, '');
}
