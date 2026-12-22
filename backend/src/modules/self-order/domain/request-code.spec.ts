import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, CODE_LENGTH, generateCode } from './request-code.js';

describe('generateCode', () => {
  it('writes 6 characters of the unambiguous alphabet', () => {
    const code = generateCode((size) => new Uint8Array(size).map((_, index) => index * 7));
    expect(code).toHaveLength(CODE_LENGTH);
    expect([...code].every((char) => CODE_ALPHABET.includes(char))).toBe(true);
  });

  it('never uses characters that look alike', () => {
    expect(CODE_ALPHABET).not.toMatch(/[0O1IL2Z5S8B]/);
  });

  it('skips bytes that would favour the first letters', () => {
    // 250 to 255 would map to A..H again; they are dropped and fresh bytes drawn.
    const draws = [new Uint8Array([255, 254, 0, 1, 2, 3]), new Uint8Array([4, 5, 6, 7, 8, 9])];
    const code = generateCode(() => draws.shift() ?? new Uint8Array(0));
    expect(code).toBe('ACDEFG');
  });
});
