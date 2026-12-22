import { describe, expect, it } from 'vitest';
import { detectLogoType, isLogoFileName } from './logo.js';

const bytes = (...values: number[]) => Uint8Array.from(values);

describe('detectLogoType', () => {
  it('recognizes PNG, JPEG and WebP by their signature', () => {
    expect(detectLogoType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe('png');
    expect(detectLogoType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpeg');
    expect(detectLogoType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe('webp');
  });

  it('refuses SVG, even when it claims to be an image', () => {
    expect(detectLogoType(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toBeNull();
  });

  it('refuses a RIFF file that is not WebP and an empty file', () => {
    expect(detectLogoType(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x41, 0x56, 0x49, 0x20))).toBeNull();
    expect(detectLogoType(bytes())).toBeNull();
  });
});

describe('isLogoFileName', () => {
  it('accepts only <uuid>.webp', () => {
    expect(isLogoFileName('0b6e2f4c-1d7a-4c11-9a51-6f0f3c2b8e10.webp')).toBe(true);
    expect(isLogoFileName('../../etc/passwd')).toBe(false);
    expect(isLogoFileName('0b6e2f4c-1d7a-4c11-9a51-6f0f3c2b8e10.svg')).toBe(false);
  });
});
