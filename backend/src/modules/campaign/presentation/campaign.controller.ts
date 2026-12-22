import { Body, Controller, Delete, Get, Put, UploadedFile, UseFilters, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ZodPipe } from '../../../shared/http/zod-body.pipe.js';
import { Clock } from '../../../shared/time/clock.js';
import { Requires } from '../../auth/presentation/auth.decorators.js';
import { GetCurrentCampaignUseCase } from '../application/get-current-campaign.use-case.js';
import { RemoveLogoUseCase, ReplaceLogoUseCase } from '../application/logo.use-cases.js';
import { SaveCampaignUseCase } from '../application/save-campaign.use-case.js';
import { LOGO_MAX_BYTES } from '../domain/logo.js';
import { campaignSchema, type CampaignBody } from './campaign.schema.js';
import { toCampaignView } from './campaign.view.js';
import { LogoUploadErrorsFilter } from './logo-upload-errors.filter.js';

@Controller('campaigns/current')
export class CampaignController {
  constructor(
    private readonly getCurrent: GetCurrentCampaignUseCase,
    private readonly save: SaveCampaignUseCase,
    private readonly replaceLogo: ReplaceLogoUseCase,
    private readonly removeLogo: RemoveLogoUseCase,
    private readonly clock: Clock,
  ) {}

  @Get()
  async current() {
    return toCampaignView(await this.getCurrent.execute(), this.clock.today());
  }

  @Put()
  @Requires('campaign:configure')
  async update(@Body(new ZodPipe(campaignSchema)) body: CampaignBody) {
    return toCampaignView(await this.save.execute(body), this.clock.today());
  }

  @Put('logo')
  @Requires('campaign:configure')
  @UseFilters(LogoUploadErrorsFilter)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: LOGO_MAX_BYTES, files: 1, fields: 0, parts: 1 },
    }),
  )
  async uploadLogo(@UploadedFile() file: Express.Multer.File | undefined) {
    return toCampaignView(await this.replaceLogo.execute(file?.buffer), this.clock.today());
  }

  @Delete('logo')
  @Requires('campaign:configure')
  async deleteLogo() {
    return toCampaignView(await this.removeLogo.execute(), this.clock.today());
  }
}
