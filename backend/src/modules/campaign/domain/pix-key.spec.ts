import { describe, expect, it } from 'vitest';
import { normalizePixKey } from './pix-key.js';

// Made-up documents whose check digits are valid; they belong to no one on purpose.
const VALID_CPF = '529.982.247-25';
const VALID_CNPJ = '11.444.777/0001-61';

describe('normalizePixKey', () => {
  it('keeps only the digits of a valid CPF or CNPJ', () => {
    expect(normalizePixKey('cpf', VALID_CPF)).toBe('52998224725');
    expect(normalizePixKey('cnpj', VALID_CNPJ)).toBe('11444777000161');
  });

  it('refuses wrong check digits and repeated digits', () => {
    expect(normalizePixKey('cpf', '529.982.247-24')).toBeNull();
    expect(normalizePixKey('cpf', '111.111.111-11')).toBeNull();
    expect(normalizePixKey('cnpj', '11.444.777/0001-62')).toBeNull();
    expect(normalizePixKey('cnpj', '00000000000000')).toBeNull();
  });

  it('lowercases an e-mail and limits its length', () => {
    expect(normalizePixKey('email', ' Pix@Exemplo.ORG ')).toBe('pix@exemplo.org');
    expect(normalizePixKey('email', 'sem-arroba.org')).toBeNull();
    expect(normalizePixKey('email', `${'a'.repeat(70)}@exemplo.org`)).toBeNull();
  });

  it('writes a phone as +55 with area code', () => {
    expect(normalizePixKey('phone', '(00) 90000-0000')).toBe('+5500900000000');
    expect(normalizePixKey('phone', '+55 00 90000-0000')).toBe('+5500900000000');
    expect(normalizePixKey('phone', '0000-0000')).toBeNull();
  });

  it('lowercases a random key and checks its shape', () => {
    expect(normalizePixKey('random', '0B6E2F4C-1D7A-4C11-9A51-6F0F3C2B8E10')).toBe('0b6e2f4c-1d7a-4c11-9a51-6f0f3c2b8e10');
    expect(normalizePixKey('random', '0b6e2f4c1d7a4c119a516f0f3c2b8e10')).toBeNull();
  });
});
