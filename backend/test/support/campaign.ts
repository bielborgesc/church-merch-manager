import type { NestExpressApplication } from '@nestjs/platform-express';
import { EnsureCampaignUseCase } from '../../src/modules/campaign/application/ensure-campaign.use-case.js';
import { api } from './test-app.js';

export interface CampaignView {
  id: string;
  garmentTypes: { id: string; name: string; allowsKids: boolean; active: boolean }[];
  colors: { id: string; name: string; hex: string; active: boolean }[];
  batches: {
    id: string;
    number: number;
    startsOn: string;
    endsOn: string;
    prices: { garmentTypeId: string; amountCents: number }[];
    installments: { number: number; dueOn: string; amountCents: number | null }[];
  }[];
  currentBatchId: string | null;
  [key: string]: unknown;
}

/** Invented group (RN-33). */
export function campaignBody(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Camisetas 2027',
    year: 2027,
    branding: { organizationName: 'Juventude Exemplo', congregation: 'Congregação Central', pdfTitle: 'Pedido de camisetas' },
    pix: { keyType: 'email', key: 'Pix@Exemplo.org', holder: 'Tesouraria Exemplo', bank: null },
    chargeMessageTemplate: 'Olá, {nome}! Falta {valor}.',
    selfOrder: { enabled: true, slug: 'juventude-exemplo', whatsAppPhone: '00990001234' },
    confirmationMessageTemplate: 'Olá, {nome}! Pedido {codigo} confirmado: {valor}.',
    garmentTypes: [
      { id: 'new-t-normal', name: 'Normal', allowsKids: true, active: true },
      { id: 'new-t-vestido', name: 'Vestido', allowsKids: false, active: true },
    ],
    colors: [
      { id: 'new-c-areia', name: 'Areia', hex: '#c8b48e', active: true },
      { id: 'new-c-oceano', name: 'Oceano', hex: '#3F7FB5', active: true },
    ],
    adultSizes: ['P', 'M', 'G'],
    kidsSizes: ['4', '8'],
    batches: [
      {
        id: 'new-b-1',
        number: 1,
        startsOn: '2027-04-01',
        endsOn: '2027-04-30',
        prices: [
          { garmentTypeId: 'new-t-normal', amountCents: 4500 },
          { garmentTypeId: 'new-t-vestido', amountCents: 7500 },
        ],
        installments: [
          { number: 1, dueOn: '2027-05-10' },
          { number: 2, dueOn: '2027-06-10' },
        ],
      },
      {
        id: 'new-b-2',
        number: 2,
        startsOn: '2027-05-01',
        endsOn: '2027-05-31',
        prices: [
          { garmentTypeId: 'new-t-normal', amountCents: 5000 },
          { garmentTypeId: 'new-t-vestido', amountCents: 8000 },
        ],
        installments: [{ number: 1, dueOn: '2027-06-10' }],
      },
    ],
    ...overrides,
  };
}

/** The standard campaign of the tests: types Normal/Vestido, colors Areia/Oceano, batches 1 (April) and 2 (May). */
export async function setUpCampaign(app: NestExpressApplication, adminToken: string): Promise<CampaignView> {
  await app.get(EnsureCampaignUseCase).execute();
  const response = await api(app).put('/campaigns/current', campaignBody(), adminToken).expect(200);
  return response.body as CampaignView;
}

export function catalogOf(campaign: CampaignView) {
  const [normal, dress] = campaign.garmentTypes;
  const [sand, ocean] = campaign.colors;
  const [batch1, batch2] = campaign.batches;
  return { normal: normal!.id, dress: dress!.id, sand: sand!.id, ocean: ocean!.id, batch1: batch1!.id, batch2: batch2!.id };
}
