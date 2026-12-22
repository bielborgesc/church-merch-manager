// Address of the public order page (RN-36): /p/<slug>.

export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

/** "Camisetas 2027!" → "camisetas-2027": what the person types becomes a valid slug. */
export function toSlug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 40);
}

export function selfOrderUrl(slug: string): string {
  return `${window.location.origin}/p/${slug}`;
}
