import type { Campaign, Catalog, PricedItem } from '../api/types';
import { itemLabel } from './catalog';
import { formatMoney } from './money';
import { firstName } from './text';

// WhatsApp messages. The app never sends anything: it only opens WhatsApp with
// the text ready (RN-20, RN-43).

export interface MessageVariable {
  token: string;
  label: string;
}

export const CHARGE_VARIABLES: MessageVariable[] = [
  { token: '{nome}', label: 'Primeiro nome' },
  { token: '{valor}', label: 'Valor que falta' },
  { token: '{evento}', label: 'Nome do evento' },
  { token: '{chave}', label: 'Chave Pix' },
  { token: '{titular}', label: 'Titular do Pix' },
];

export const CONFIRMATION_VARIABLES: MessageVariable[] = [
  { token: '{nome}', label: 'Primeiro nome' },
  { token: '{codigo}', label: 'Código do pedido' },
  { token: '{valor}', label: 'Total do pedido' },
  { token: '{evento}', label: 'Nome do evento' },
  { token: '{chave}', label: 'Chave Pix' },
  { token: '{titular}', label: 'Titular do Pix' },
];

export const DEFAULT_CHARGE_TEMPLATE = [
  'Olá, {nome}! Tudo bem?',
  'Passando para lembrar do seu pedido ({evento}): falta {valor}.',
  'Pix: {chave} ({titular}).',
  'Qualquer dúvida, é só me chamar. Obrigado!',
].join('\n\n');

export const DEFAULT_CONFIRMATION_TEMPLATE = [
  'Olá, {nome}! Seu pedido {codigo} ({evento}) está confirmado.',
  'Total: {valor}.',
  'Pix: {chave} ({titular}).',
  'Depois de pagar, mande o comprovante aqui. Obrigado!',
].join('\n\n');

const PIX_TOKENS = ['{chave}', '{titular}'];

type MessageCampaign = Pick<Campaign, 'name' | 'pix'>;

/**
 * Fills a template. Without a Pix key, every paragraph that mentions the key or
 * the holder is dropped, so the message never shows a blank.
 */
function fillTemplate(template: string, campaign: MessageCampaign, values: { name: string; cents: number; code?: string }): string {
  const tokens: Record<string, string> = {
    '{nome}': firstName(values.name),
    '{valor}': formatMoney(values.cents),
    '{evento}': campaign.name,
    '{chave}': campaign.pix?.key ?? '',
    '{titular}': campaign.pix?.holder ?? '',
    '{codigo}': values.code ?? '',
  };
  return template
    .split(/\n\s*\n/)
    .filter((paragraph) => campaign.pix || !PIX_TOKENS.some((token) => paragraph.includes(token)))
    .join('\n\n')
    .replace(/\{(nome|valor|evento|chave|titular|codigo)\}/g, (token) => tokens[token])
    .replace(/\u00a0/g, ' ') // plain spaces read better in a chat message
    .trim();
}

export function renderChargeMessage(
  campaign: MessageCampaign & Pick<Campaign, 'chargeMessageTemplate'>,
  personName: string,
  dueCents: number,
): string {
  return fillTemplate(campaign.chargeMessageTemplate, campaign, { name: personName, cents: dueCents });
}

export function renderConfirmationMessage(
  campaign: MessageCampaign & Pick<Campaign, 'confirmationMessageTemplate'>,
  order: { name: string; code: string; totalCents: number },
): string {
  return fillTemplate(campaign.confirmationMessageTemplate, campaign, { name: order.name, cents: order.totalCents, code: order.code });
}

/** What the person sends to the group after ordering on the public page (RN-36). */
export function buildSelfOrderMessage(
  campaign: Catalog & { name: string },
  receipt: { code: string; name: string; items: PricedItem[]; totalCents: number },
): string {
  const lines = receipt.items.map((item) => {
    const forWhom = item.forWhom ? ` (${item.forWhom})` : '';
    return `• ${itemLabel(campaign, item)}${forWhom}: ${formatMoney(item.amountCents)}`;
  });
  return [
    `Olá! Fiz meu pedido de ${campaign.name} pelo link.`,
    `Código: ${receipt.code}\nNome: ${receipt.name}`,
    lines.join('\n'),
    `Total: ${formatMoney(receipt.totalCents)}`,
  ]
    .join('\n\n')
    .replace(/\u00a0/g, ' ');
}

/** Phone with area code, digits only (no country code). */
export function whatsAppLink(phone: string, message: string): string {
  return `https://wa.me/55${phone}?text=${encodeURIComponent(message)}`;
}
