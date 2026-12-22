const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** 14500 → "R$ 145,00". The API always speaks in cents (RN-18). */
export function formatMoney(cents: number): string {
  // Intl keeps a no-break space after "R$", so the symbol never wraps away from the number.
  return currency.format(cents / 100);
}

/** "R$ 145" for whole values, "R$ 145,50" otherwise: shorter where space is tight. */
export function formatMoneyShort(cents: number): string {
  if (cents % 100 !== 0) return formatMoney(cents);
  return `R$\u00a0${(cents / 100).toLocaleString('pt-BR')}`;
}

/** Reads what a person types ("95", "95,5", "1.250,00") as cents. Returns null when unreadable. */
export function parseMoneyInput(text: string): number | null {
  const cleaned = text.replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

/** 9500 → "95,00", the format used to prefill money inputs. */
export function centsToInput(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
