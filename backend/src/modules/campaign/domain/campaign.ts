import type { IsoDate } from '../../../shared/domain/calendar.js';
import type { PixKeyType } from './pix-key.js';

export interface GarmentType {
  id: string;
  name: string;
  allowsKids: boolean;
  active: boolean;
}

export interface Color {
  id: string;
  name: string;
  hex: string;
  active: boolean;
}

export interface BatchPrice {
  garmentTypeId: string;
  amountCents: number;
}

export interface Installment {
  number: number;
  dueOn: IsoDate;
  /** Fixed amount of this installment; null takes an even share of what was sold (RN-29). */
  amountCents: number | null;
}

export interface Batch {
  id: string;
  number: number;
  startsOn: IsoDate;
  endsOn: IsoDate;
  prices: BatchPrice[];
  installments: Installment[];
}

export interface PixSettings {
  keyType: PixKeyType;
  key: string;
  holder: string;
  bank: string | null;
}

export interface Branding {
  organizationName: string;
  congregation: string;
  logoFileName: string | null;
  pdfTitle: string;
}

/** RN-36: the public order page at /p/<slug>. */
export interface SelfOrderSettings {
  enabled: boolean;
  slug: string;
  /** Digits with area code; receives the "send my order" message. Required to turn on. */
  whatsAppPhone: string | null;
}

/** The campaign of the year: catalog, batches, brand and Pix (RN-01 to RN-03, RN-34). */
export interface Campaign {
  id: string;
  name: string;
  year: number;
  branding: Branding;
  pix: PixSettings | null;
  chargeMessageTemplate: string;
  selfOrder: SelfOrderSettings;
  /** RN-43: reply after confirming a public order. */
  confirmationMessageTemplate: string;
  garmentTypes: GarmentType[];
  colors: Color[];
  adultSizes: string[];
  kidsSizes: string[];
  batches: Batch[];
}

/** RN-03: the batch whose period contains today, if any. */
export function currentBatchOf(batches: readonly Batch[], today: IsoDate): Batch | null {
  return batches.find((batch) => batch.startsOn <= today && today <= batch.endsOn) ?? null;
}

export function priceOf(batch: Batch, garmentTypeId: string): number | null {
  return batch.prices.find((price) => price.garmentTypeId === garmentTypeId)?.amountCents ?? null;
}

export function batchLabel(number: number): string {
  return `Lote ${number}`;
}
