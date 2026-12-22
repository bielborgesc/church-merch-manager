/**
 * The app's own, generic identity. Everything that brands a group (organization
 * name, event, logo, PDF title, Pix) is set per campaign on the "Campanha" screen.
 */
export const APP_CONFIG = {
  name: 'Merchly',
  tagline: 'Pré-venda de camisetas e produtos, do pedido à entrega',
  /** App mark (public/favicon.svg). The PWA icons in public/icons use the same drawing. */
  appIconUrl: '/favicon.svg',
} as const;
