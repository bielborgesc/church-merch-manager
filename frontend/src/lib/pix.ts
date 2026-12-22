import type { PixKeyType } from '../api/types';

// Format checks for the five kinds of Pix key. The backend repeats them;
// here they only give the admin feedback while typing.

export const PIX_KEY_TYPES: { value: PixKeyType; label: string; placeholder: string; inputMode: 'numeric' | 'email' | 'tel' | 'text' }[] = [
  { value: 'cpf', label: 'CPF', placeholder: '000.000.000-00', inputMode: 'numeric' },
  { value: 'cnpj', label: 'CNPJ', placeholder: '00.000.000/0000-00', inputMode: 'numeric' },
  { value: 'email', label: 'E-mail', placeholder: 'pix@exemplo.org', inputMode: 'email' },
  { value: 'phone', label: 'Telefone', placeholder: '(00) 90000-0000', inputMode: 'tel' },
  { value: 'random', label: 'Aleatória', placeholder: '00000000-0000-0000-0000-000000000000', inputMode: 'text' },
];

function digits(text: string): string {
  return text.replace(/\D/g, '');
}

/** Mod-11 check digits shared by CPF and CNPJ. */
function checkDigit(numbers: number[], weights: number[]): number {
  const sum = numbers.reduce((total, value, index) => total + value * weights[index], 0);
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

function isValidCpf(value: string): boolean {
  if (value.length !== 11 || /^(\d)\1+$/.test(value)) return false;
  const numbers = [...value].map(Number);
  const first = checkDigit(numbers.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(numbers.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return first === numbers[9] && second === numbers[10];
}

function isValidCnpj(value: string): boolean {
  if (value.length !== 14 || /^(\d)\1+$/.test(value)) return false;
  const numbers = [...value].map(Number);
  const first = checkDigit(numbers.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = checkDigit(numbers.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return first === numbers[12] && second === numbers[13];
}

/** Returns the key in the format banks accept, or null when it does not match the type. */
export function normalizePixKey(type: PixKeyType, raw: string): string | null {
  const text = raw.trim();
  switch (type) {
    case 'cpf':
      return isValidCpf(digits(text)) ? digits(text) : null;
    case 'cnpj':
      return isValidCnpj(digits(text)) ? digits(text) : null;
    case 'email': {
      const email = text.toLowerCase();
      return email.length <= 77 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
    }
    case 'phone': {
      const national = digits(text).replace(/^55(?=\d{10,11}$)/, '');
      return national.length === 10 || national.length === 11 ? `+55${national}` : null;
    }
    case 'random': {
      const uuid = text.toLowerCase();
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(uuid) ? uuid : null;
    }
  }
}

export const PIX_KEY_ERROR: Record<PixKeyType, string> = {
  cpf: 'CPF inválido. Confira os 11 números.',
  cnpj: 'CNPJ inválido. Confira os 14 números.',
  email: 'E-mail inválido.',
  phone: 'Telefone precisa ter DDD e 10 ou 11 números.',
  random: 'Chave aleatória tem 32 letras e números, no formato 8-4-4-4-12.',
};
