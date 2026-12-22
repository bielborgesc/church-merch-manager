import type { Campaign, Installment } from '../domain/campaign.js';
import { currentBatchOf } from '../domain/campaign.js';
import type { IsoDate } from '../../../shared/domain/calendar.js';

export const LOGO_URL_PREFIX = '/api/files/logos/';

/** The Campaign type of the contract, section 3. */
export function toCampaignView(campaign: Campaign, today: IsoDate) {
  return {
    id: campaign.id,
    name: campaign.name,
    year: campaign.year,
    branding: {
      organizationName: campaign.branding.organizationName,
      congregation: campaign.branding.congregation,
      logoUrl: campaign.branding.logoFileName ? `${LOGO_URL_PREFIX}${campaign.branding.logoFileName}` : null,
      pdfTitle: campaign.branding.pdfTitle,
    },
    pix: campaign.pix,
    chargeMessageTemplate: campaign.chargeMessageTemplate,
    selfOrder: campaign.selfOrder,
    confirmationMessageTemplate: campaign.confirmationMessageTemplate,
    garmentTypes: campaign.garmentTypes,
    colors: campaign.colors,
    adultSizes: campaign.adultSizes,
    kidsSizes: campaign.kidsSizes,
    batches: campaign.batches.map((batch) => ({
      ...batch,
      installments: batch.installments.map((installment: Installment) => ({ ...installment })),
    })),
    currentBatchId: currentBatchOf(campaign.batches, today)?.id ?? null,
  };
}
