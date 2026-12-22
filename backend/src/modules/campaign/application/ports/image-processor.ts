/** Decodes an image and writes it again as a clean WebP. */
export abstract class ImageProcessor {
  /**
   * Re-encodes as WebP with the longer side up to maxSide pixels, dropping metadata
   * (EXIF, location) and anything hidden in the original. Null when it cannot be decoded.
   */
  abstract toWebp(bytes: Buffer, maxSide: number): Promise<Buffer | null>;
}
