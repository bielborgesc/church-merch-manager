import { Module } from '@nestjs/common';
import { EnsureCampaignUseCase } from './application/ensure-campaign.use-case.js';
import { GetCurrentCampaignUseCase } from './application/get-current-campaign.use-case.js';
import { ReadLogoUseCase, RemoveLogoUseCase, ReplaceLogoUseCase } from './application/logo.use-cases.js';
import { CampaignRepository } from './application/ports/campaign-repository.js';
import { ImageProcessor } from './application/ports/image-processor.js';
import { LogoStorage } from './application/ports/logo-storage.js';
import { SaveCampaignUseCase } from './application/save-campaign.use-case.js';
import { DiskLogoStorage } from './infrastructure/disk-logo-storage.js';
import { PrismaCampaignRepository } from './infrastructure/prisma-campaign.repository.js';
import { SharpImageProcessor } from './infrastructure/sharp-image-processor.js';
import { CampaignController } from './presentation/campaign.controller.js';
import { FilesController } from './presentation/files.controller.js';

@Module({
  controllers: [CampaignController, FilesController],
  providers: [
    GetCurrentCampaignUseCase,
    SaveCampaignUseCase,
    ReplaceLogoUseCase,
    RemoveLogoUseCase,
    ReadLogoUseCase,
    EnsureCampaignUseCase,
    { provide: CampaignRepository, useClass: PrismaCampaignRepository },
    { provide: ImageProcessor, useClass: SharpImageProcessor },
    { provide: LogoStorage, useClass: DiskLogoStorage },
  ],
  exports: [GetCurrentCampaignUseCase, EnsureCampaignUseCase, CampaignRepository],
})
export class CampaignModule {}
