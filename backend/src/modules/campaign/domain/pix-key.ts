import { digitsOnly } from '../../../shared/domain/text.js';

export const PIX_KEY_TYPES = ['cpf', 'cnpj', 'email', 'phone', 'random'] as const;

export type PixKeyType = (typeof PIX_KEY_TYPES)[number];

export const PIX_KEY_ERROR: Record<PixKeyType, string> = {
  cpf: 'CPF inválido. Confira os 11 números.',
  cnpj: 'CNPJ inválido. Confira os 14 números.',
  email: 'E-mail inválido.',
  phone: 'Telefone precisa ter DDD e 10 ou 11 números.',
  random: 'Chave aleatória tem 32 letras e números, no formato 8-4-4-4-12.',
};

const MAX_EMAIL_KEY_LENGTH = 77;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RANDOM_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CPF_WEIGHTS = { first: [10, 9, 8, 7, 6, 5, 4, 3, 2], second: [11, 10, 9, 8, 7, 6, 5, 4, 3, 2] };
const CNPJ_WEIGHTS = { first: [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], second: [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] };

/** Mod-11 check digit shared by CPF and CNPJ. */
function checkDigit(numbers: number[], weights: number[]): number {
  const sum = weights.reduce((total, weight, index) => total + weight * numbers[index]!, 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

function hasValidCheckDigits(value: string, length: number, weights: { first: number[]; second: number[] }): boolean {
  if (value.length !== length || /^(\d)\1+$/.test(value)) return false;
  const numbers = [...value].map(Number);
  return (
    checkDigit(numbers, weights.first) === numbers[length - 2] && checkDigit(numbers, weights.second) === numbers[length - 1]
  );
}

/**
 * The key in the format banks accept, or null when it does not fit its type
 * (contract, section 3, "Chave Pix"). The frontend repeats these rules only as a hint.
 */
export function normalizePixKey(type: PixKeyType, raw: string): string | null {
  const text = raw.trim();
  switch (type) {
    case 'cpf': {
      const value = digitsOnly(text);
      return hasValidCheckDigits(value, 11, CPF_WEIGHTS) ? value : null;
    }
    case 'cnpj': {
      const value = digitsOnly(text);
      return hasValidCheckDigits(value, 14, CNPJ_WEIGHTS) ? value : null;
    }
    case 'email': {
      const email = text.toLowerCase();
      return email.length <= MAX_EMAIL_KEY_LENGTH && EMAIL.test(email) ? email : null;
    }
    case 'phone': {
      const national = digitsOnly(text).replace(/^55(?=\d{10,11}$)/, '');
      return national.length === 10 || national.length === 11 ? `+55${national}` : null;
    }
    case 'random': {
      const uuid = text.toLowerCase();
      return RANDOM_KEY.test(uuid) ? uuid : null;
    }
  }
}
