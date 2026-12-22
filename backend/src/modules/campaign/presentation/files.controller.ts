import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { basename, dirname } from 'node:path';
import { notFound } from '../../../shared/domain/domain-error.js';
import { Public } from '../../auth/presentation/auth.decorators.js';
import { ReadLogoUseCase } from '../application/logo.use-cases.js';

const ONE_YEAR_SECONDS = 31_536_000;

/**
 * Public: <img> and the PDF cannot send the token. The name is a random UUID that
 * changes on every upload, and a logo is not sensitive (contract, section 3).
 */
@Controller('files/logos')
export class FilesController {
  constructor(private readonly readLogo: ReadLogoUseCase) {}

  @Public()
  @Get(':fileName')
  async logo(@Param('fileName') fileName: string, @Res() response: Response): Promise<void> {
    const path = await this.readLogo.execute(fileName);
    if (!path) throw notFound('Arquivo não encontrado.');
    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', `public, max-age=${ONE_YEAR_SECONDS}, immutable`);
    response.setHeader('Content-Security-Policy', "default-src 'none'");
    // With `root`, the dotfiles check looks only at the file name, not at the upload
    // folder (which may sit under a hidden one such as ~/.local/share).
    response.sendFile(basename(path), { root: dirname(path), dotfiles: 'deny', headers: { 'Content-Type': 'image/webp' } });
  }
}
