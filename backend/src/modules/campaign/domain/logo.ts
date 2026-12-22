/** Contract, section 3: PNG, JPEG or WebP up to 1 MB. */
export const LOGO_MAX_BYTES = 1024 * 1024;
/** The re-encoded logo fits in this square. */
export const LOGO_MAX_SIDE_PX = 512;

export type LogoSourceType = 'png' | 'jpeg' | 'webp';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];
const WEBP_TAG_OFFSET = 8;

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

/**
 * The type the bytes really are, read from their signature: never from the file name
 * or the Content-Type the browser sent. SVG and anything else give null.
 */
export function detectLogoType(bytes: Uint8Array): LogoSourceType | null {
  if (startsWith(bytes, PNG_SIGNATURE)) return 'png';
  if (startsWith(bytes, JPEG_SIGNATURE)) return 'jpeg';
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, WEBP_TAG_OFFSET)) return 'webp';
  return null;
}

const LOGO_FILE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

/** Stored logos are "<uuid>.webp"; any other name is refused before touching the disk. */
export function isLogoFileName(name: string): boolean {
  return LOGO_FILE_NAME.test(name);
}
