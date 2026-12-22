import { Injectable } from '@nestjs/common';
import type { Campaign } from '../domain/campaign.js';
import { noActiveCampaign } from './campaign-errors.js';
import { CampaignRepository } from './ports/campaign-repository.js';

@Injectable()
export class GetCurrentCampaignUseCase {
  constructor(private readonly campaigns: CampaignRepository) {}

  async execute(): Promise<Campaign> {
    const campaign = await this.campaigns.findActive();
    if (!campaign) throw noActiveCampaign();
    return campaign;
  }
}
