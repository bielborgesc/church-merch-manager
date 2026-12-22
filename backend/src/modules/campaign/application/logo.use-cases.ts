import { Injectable } from '@nestjs/common';
import { DomainError, ValidationError } from '../../../shared/domain/domain-error.js';
import type { Campaign } from '../domain/campaign.js';
import { detectLogoType, LOGO_MAX_BYTES, LOGO_MAX_SIDE_PX } from '../domain/logo.js';
import { noActiveCampaign } from './campaign-errors.js';
import { CampaignRepository } from './ports/campaign-repository.js';
import { ImageProcessor } from './ports/image-processor.js';
import { LogoStorage } from './ports/logo-storage.js';

export const logoTooLarge = () => new DomainError('too_large', 'FILE_TOO_LARGE', 'A imagem pode ter até 1 MB.');

@Injectable()
export class ReplaceLogoUseCase {
  constructor(
    private readonly campaigns: CampaignRepository,
    private readonly images: ImageProcessor,
    private readonly storage: LogoStorage,
  ) {}

  async execute(upload: Buffer | undefined): Promise<Campaign> {
    if (!upload || upload.length === 0) throw new ValidationError({ file: 'Escolha uma imagem.' });
    if (upload.length > LOGO_MAX_BYTES) throw logoTooLarge();
    if (!detectLogoType(upload)) throw new ValidationError({ file: 'Use uma imagem PNG, JPG ou WebP.' });

    const webp = await this.images.toWebp(upload, LOGO_MAX_SIDE_PX);
    if (!webp) throw new ValidationError({ file: 'Não foi possível abrir a imagem. Tente outra.' });

    const fileName = await this.storage.save(webp);
    try {
      const previous = await this.swapLogo(fileName);
      if (previous) await this.storage.remove(previous);
    } catch (error) {
      await this.storage.remove(fileName);
      throw error;
    }
    return this.current();
  }

  /** Points the campaign at the new file and returns the old one. */
  private swapLogo(fileName: string): Promise<string | null> {
    return this.campaigns.transaction(async (tx) => {
      const campaign = await tx.lockActive();
      if (!campaign) throw noActiveCampaign();
      await tx.setLogo(campaign.id, fileName);
      return campaign.branding.logoFileName;
    });
  }

  private async current(): Promise<Campaign> {
    const campaign = await this.campaigns.findActive();
    if (!campaign) throw noActiveCampaign();
    return campaign;
  }
}

@Injectable()
export class RemoveLogoUseCase {
  constructor(
    private readonly campaigns: CampaignRepository,
    private readonly storage: LogoStorage,
  ) {}

  async execute(): Promise<Campaign> {
    const previous = await this.campaigns.transaction(async (tx) => {
      const campaign = await tx.lockActive();
      if (!campaign) throw noActiveCampaign();
      await tx.setLogo(campaign.id, null);
      return campaign.branding.logoFileName;
    });
    if (previous) await this.storage.remove(previous);
    const campaign = await this.campaigns.findActive();
    if (!campaign) throw noActiveCampaign();
    return campaign;
  }
}

@Injectable()
export class ReadLogoUseCase {
  constructor(private readonly storage: LogoStorage) {}

  /** Absolute path of the file, or null: unknown names never reach the disk. */
  execute(fileName: string): Promise<string | null> {
    return this.storage.pathOf(fileName);
  }
}
