import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Clock } from '../../../shared/time/clock.js';
import type { Campaign } from '../domain/campaign.js';
import { initialCampaign } from '../domain/initial-campaign.js';
import { CampaignRepository } from './ports/campaign-repository.js';

const SLUG_SUFFIX_BYTES = 3;

/** A fresh installation gets an empty campaign for the admin to configure. */
@Injectable()
export class EnsureCampaignUseCase {
  constructor(
    private readonly campaigns: CampaignRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<{ campaign: Campaign; created: boolean }> {
    const existing = await this.campaigns.findActive();
    if (existing) return { campaign: existing, created: false };
    const year = Number(this.clock.today().slice(0, 4));
    const slugSuffix = randomBytes(SLUG_SUFFIX_BYTES).toString('hex');
    return { campaign: await this.campaigns.create(initialCampaign(year, slugSuffix)), created: true };
  }
}
