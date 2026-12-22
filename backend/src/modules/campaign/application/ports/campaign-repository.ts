import type { Campaign } from '../../domain/campaign.js';
import type { CampaignInput, CampaignUsage } from '../../domain/campaign-input.js';

/** Writes run inside this, with the active campaign locked until the end. */
export interface CampaignTransaction {
  lockActive(): Promise<Campaign | null>;
  usage(campaignId: string): Promise<CampaignUsage>;
  /** Another campaign already answers at /p/<slug>. */
  isSlugTaken(slug: string, exceptCampaignId: string): Promise<boolean>;
  /** Replaces the settings; temporary "new-" ids get real ones, references included. */
  replace(campaignId: string, input: CampaignInput): Promise<void>;
  setLogo(campaignId: string, fileName: string | null): Promise<void>;
}

export abstract class CampaignRepository {
  abstract findActive(): Promise<Campaign | null>;

  abstract create(input: CampaignInput): Promise<Campaign>;

  abstract transaction<T>(work: (tx: CampaignTransaction) => Promise<T>): Promise<T>;
}
