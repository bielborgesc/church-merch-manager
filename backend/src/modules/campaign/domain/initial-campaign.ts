import type { CampaignInput } from './campaign-input.js';

/** Same text the frontend offers as a starting point. */
export const DEFAULT_CHARGE_TEMPLATE = [
  'Olá, {nome}! Tudo bem?',
  'Passando para lembrar do seu pedido ({evento}): falta {valor}.',
  'Pix: {chave} ({titular}).',
  'Qualquer dúvida, é só me chamar. Obrigado!',
].join('\n\n');

/** Same text the frontend offers as a starting point (RN-43). */
export const DEFAULT_CONFIRMATION_TEMPLATE = [
  'Olá, {nome}! Seu pedido {codigo} ({evento}) está confirmado.',
  'Total: {valor}.',
  'Pix: {chave} ({titular}).',
  'Depois de pagar, mande o comprovante aqui. Obrigado!',
].join('\n\n');

/**
 * An empty campaign for a fresh installation, so the admin has something to open on
 * the settings screen. Neutral words only: the group sets its own brand there.
 */
export function initialCampaign(year: number, slugSuffix: string): CampaignInput {
  return {
    name: `Campanha ${year}`,
    year,
    branding: { organizationName: 'Meu grupo', congregation: '', pdfTitle: 'Pedido ao fornecedor' },
    pix: null,
    chargeMessageTemplate: DEFAULT_CHARGE_TEMPLATE,
    // Off until the admin chooses the address; the suffix keeps the slug unique.
    selfOrder: { enabled: false, slug: `campanha-${year}-${slugSuffix}`, whatsAppPhone: null },
    confirmationMessageTemplate: DEFAULT_CONFIRMATION_TEMPLATE,
    garmentTypes: [],
    colors: [],
    adultSizes: ['PP', 'P', 'M', 'G', 'GG', 'EG', 'EXG', 'G2', 'G3'],
    kidsSizes: ['1', '2', '4', '6', '8', '10', '12', '14', '16'],
    batches: [],
  };
}
