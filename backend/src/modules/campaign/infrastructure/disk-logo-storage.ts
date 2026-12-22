import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Environment } from '../../../config/environment.js';
import { LogoStorage } from '../application/ports/logo-storage.js';
import { isLogoFileName } from '../domain/logo.js';

const LOGO_FOLDER = 'logos';

@Injectable()
export class DiskLogoStorage extends LogoStorage {
  private readonly folder: string;

  constructor(config: ConfigService<Environment, true>) {
    super();
    this.folder = join(config.get('UPLOAD_DIR', { infer: true }), LOGO_FOLDER);
  }

  async save(bytes: Buffer): Promise<string> {
    await mkdir(this.folder, { recursive: true, mode: 0o750 });
    const fileName = `${randomUUID()}.webp`;
    // "wx": never overwrite an existing file.
    await writeFile(join(this.folder, fileName), bytes, { flag: 'wx', mode: 0o640 });
    return fileName;
  }

  async remove(fileName: string): Promise<void> {
    if (!isLogoFileName(fileName)) return;
    await rm(join(this.folder, fileName), { force: true });
  }

  async pathOf(fileName: string): Promise<string | null> {
    if (!isLogoFileName(fileName)) return null;
    const path = join(this.folder, fileName);
    try {
      return (await stat(path)).isFile() ? path : null;
    } catch {
      return null;
    }
  }
}
