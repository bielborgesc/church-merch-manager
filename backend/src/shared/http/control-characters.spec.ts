import { describe, expect, it } from 'vitest';
import { findNullCharacters } from './control-characters.js';

describe('findNullCharacters', () => {
  it('names every text with a NUL character, by its dotted path', () => {
    const body = { name: 'Ana\u0000', items: [{ forWhom: 'ok' }, { forWhom: '\u0000x' }], nested: { note: 'fine' } };
    expect(findNullCharacters(body)).toEqual(['name', 'items.1.forWhom']);
  });

  it('finds nothing in clean input, numbers or null', () => {
    expect(findNullCharacters({ a: 'texto', b: 1, c: null, d: [true] })).toEqual([]);
    expect(findNullCharacters('\u0000')).toEqual(['body']);
  });
});
