import { LOGO_URL_PREFIX } from '../../campaign/presentation/campaign.view.js';
import { instant } from '../../orders/presentation/order.view.js';
import type { ReviewedRequest } from '../application/order-requests.use-cases.js';
import type { PublicCampaignPage } from '../application/public-self-order.use-cases.js';
import { totalOf } from '../domain/self-order.js';

/**
 * PublicCampaign (contract, section 10): only what the public page needs. No people,
 * no totals, no internal ids beyond the catalog. Out of "open", only the brand.
 */
export function toPublicCampaignView({ campaign, status, batch, maxItems, antiBotSiteKey }: PublicCampaignPage) {
  const open = status === 'open' && batch !== null;
  return {
    slug: campaign.selfOrder.slug,
    name: campaign.name,
    branding: {
      organizationName: campaign.branding.organizationName,
      logoUrl: campaign.branding.logoFileName ? `${LOGO_URL_PREFIX}${campaign.branding.logoFileName}` : null,
    },
    status,
    batch: open ? { id: batch.id, number: batch.number, endsOn: batch.endsOn, prices: batch.prices } : null,
    garmentTypes: open ? campaign.garmentTypes.filter((type) => type.active) : [],
    colors: open ? campaign.colors.filter((color) => color.active) : [],
    adultSizes: open ? campaign.adultSizes : [],
    kidsSizes: open ? campaign.kidsSizes : [],
    maxItems,
    pix: open ? campaign.pix : null,
    whatsAppPhone: open ? campaign.selfOrder.whatsAppPhone : null,
    antiBot: antiBotSiteKey ? { provider: 'turnstile', siteKey: antiBotSiteKey } : null,
  };
}

/** OrderRequest (contract, section 11). */
export function toOrderRequestView({ request, matches }: ReviewedRequest) {
  return {
    id: request.id,
    code: request.code,
    name: request.name,
    phone: request.phone,
    batch: request.batch,
    items: request.items,
    totalCents: totalOf(request.items),
    createdAt: instant(request.createdAt),
    status: request.status,
    matches,
    decision: request.decision ? { ...request.decision, at: instant(request.decision.at) } : null,
  };
}
