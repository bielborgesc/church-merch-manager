import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { ImageProcessor } from '../application/ports/image-processor.js';

/** Refuses images that would take too much memory to decode (decompression bombs). */
const MAX_INPUT_PIXELS = 40_000_000;
const WEBP_QUALITY = 85;
const ACCEPTED_FORMATS = new Set(['png', 'jpeg', 'webp']);

@Injectable()
export class SharpImageProcessor extends ImageProcessor {
  async toWebp(bytes: Buffer, maxSide: number): Promise<Buffer | null> {
    try {
      const image = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' });
      const { format } = await image.metadata();
      if (!format || !ACCEPTED_FORMATS.has(format)) return null;
      // rotate() applies the EXIF orientation before the metadata is dropped;
      // sharp writes no metadata unless asked to.
      return await image
        .rotate()
        .resize(maxSide, maxSide, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer();
    } catch {
      return null;
    }
  }
}
