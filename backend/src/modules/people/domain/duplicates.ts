import { searchKey } from './person.js';

export type DuplicateReason = 'same_phone' | 'similar_name';

export interface DuplicateCandidate {
  id: string;
  name: string;
  phone: string | null;
}

/** A typo allowance that grows with the name, up to this many letters. */
const MAX_TYPOS = 3;
const LETTERS_PER_TYPO = 6;

/** Edits (insert, delete, replace) to turn one text into the other. */
export function editDistance(a: string, b: string): number {
  let previousRow = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const replaceCost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(previousRow[j]! + 1, row[j - 1]! + 1, previousRow[j - 1]! + replaceCost);
    }
    previousRow = row;
  }
  return previousRow[b.length]!;
}

/**
 * RN-05: names that differ only by accents, case, a middle name or a typo.
 * "Ana Beatriz Lima" is similar to "ana lima" and to "Ana Beatriz Lina".
 */
export function isSimilarName(a: string, b: string): boolean {
  const first = searchKey(a);
  const second = searchKey(b);
  if (first === second) return true;
  const firstWords = first.split(' ');
  const secondWords = second.split(' ');
  const sameEnds = firstWords.length > 1 && secondWords.length > 1 && firstWords[0] === secondWords[0] && firstWords.at(-1) === secondWords.at(-1);
  if (sameEnds) return true;
  const allowedTypos = Math.min(MAX_TYPOS, Math.floor(Math.max(first.length, second.length) / LETTERS_PER_TYPO));
  return editDistance(first, second) <= allowedTypos;
}

/** RN-05 and RN-06: the same phone is a strong warning; a similar name, a soft one. */
export interface Duplicate {
  candidate: DuplicateCandidate;
  reason: DuplicateReason;
}

export function findDuplicates(name: string, phone: string | null, candidates: readonly DuplicateCandidate[]): Duplicate[] {
  return candidates.flatMap((candidate): Duplicate[] => {
    if (phone && candidate.phone === phone) return [{ candidate, reason: 'same_phone' }];
    if (isSimilarName(name, candidate.name)) return [{ candidate, reason: 'similar_name' }];
    return [];
  });
}
