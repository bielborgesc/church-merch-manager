// Shapes of the REST contract described in docs/contrato-api.md.
// Keep this file in sync with the contract: it is the single source for the frontend.

export type Role = 'admin' | 'secretary' | 'treasurer' | 'coordinator' | 'viewer';

export interface UserRef {
  id: string;
  name: string;
}

export interface User extends UserRef {
  email: string;
  role: Role;
}

export interface AuthResponse {
  accessToken: string;
  expiresIn: number;
  user: User;
}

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
  dueOn: string;
  /**
   * Fixed amount of this installment to the supplier. Null or missing: it takes an
   * even share of what the batch sold, after the fixed ones (RN-29).
   */
  amountCents?: number | null;
}

export interface Batch {
  id: string;
  number: number;
  startsOn: string;
  endsOn: string;
  prices: BatchPrice[];
  installments: Installment[];
}

export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';

export interface PixSettings {
  keyType: PixKeyType;
  /** Normalized: digits for CPF/CNPJ, +55… for phone, lowercase e-mail, lowercase UUID. */
  key: string;
  holder: string;
  bank: string | null;
}

export interface Branding {
  organizationName: string;
  congregation: string;
  /** Served by the API; changed only through the logo endpoints. */
  logoUrl: string | null;
  pdfTitle: string;
}

export interface SelfOrderSettings {
  enabled: boolean;
  /** Lowercase letters, digits and hyphens; the page lives at /p/<slug>. */
  slug: string;
  /** Digits with area code. Receives the "Enviar meu pedido no WhatsApp" message. */
  whatsAppPhone: string | null;
}

/** What the order picker needs from a campaign, private or public. */
export type Catalog = Pick<Campaign, 'garmentTypes' | 'colors' | 'adultSizes' | 'kidsSizes'>;

export interface Campaign {
  id: string;
  /** Event name, e.g. "Camisetas 2027". */
  name: string;
  year: number;
  branding: Branding;
  pix: PixSettings | null;
  /** WhatsApp message with {nome}, {valor}, {chave}, {titular}, {evento}. */
  chargeMessageTemplate: string;
  /** Public order page (RN-36). */
  selfOrder: SelfOrderSettings;
  /** Reply after confirming a public order: charge variables plus {codigo} (RN-43). */
  confirmationMessageTemplate: string;
  garmentTypes: GarmentType[];
  colors: Color[];
  adultSizes: string[];
  kidsSizes: string[];
  batches: Batch[];
  currentBatchId: string | null;
}

export interface PersonOrderRef {
  id: string;
  batchId: string;
}

export interface Person {
  id: string;
  name: string;
  phone: string | null;
  orders: PersonOrderRef[];
}

export type DuplicateReason = 'same_phone' | 'similar_name';

export interface DuplicateMatch extends Person {
  reason: DuplicateReason;
}

export type ItemStatus = 'active' | 'cancelled' | 'transferred';

export interface Delivery {
  pickedUpBy: string;
  deliveredAt: string;
  deliveredBy: UserRef;
}

export interface Cancellation {
  at: string;
  by: UserRef;
  reason: string | null;
}

export interface Transfer {
  at: string;
  by: UserRef;
  toPerson: UserRef;
  toOrderId: string;
}

export interface Item {
  id: string;
  garmentTypeId: string;
  colorId: string;
  size: string;
  kids: boolean;
  amountCents: number;
  forWhom: string | null;
  status: ItemStatus;
  delivery: Delivery | null;
  cancellation: Cancellation | null;
  transfer: Transfer | null;
}

export type PaymentStatus = 'unpaid' | 'partial' | 'paid';

export interface Totals {
  totalCents: number;
  paidCents: number;
  dueCents: number;
  creditCents: number;
  status: PaymentStatus;
}

export interface PaymentPromise {
  dueOn: string;
  note: string | null;
  overdue: boolean;
  createdBy: UserRef;
}

export type PaymentMethod = 'pix' | 'cash' | 'card' | 'other';

export interface Payment {
  id: string;
  amountCents: number;
  paidOn: string;
  method: PaymentMethod;
  note: string | null;
  receivedBy: UserRef;
  createdAt: string;
  voided: Cancellation | null;
}

export interface OrderSummary {
  id: string;
  person: { id: string; name: string; phone: string | null };
  batch: { id: string; number: number };
  items: Item[];
  totals: Totals;
  promise: PaymentPromise | null;
  lastPaymentOn: string | null;
  cancelled: boolean;
  createdAt: string;
}

export interface OrderDetail extends OrderSummary {
  note: string | null;
  payments: Payment[];
  createdBy: UserRef;
}

export interface NewItem {
  garmentTypeId: string;
  colorId: string;
  size: string;
  kids: boolean;
  forWhom: string | null;
}

export interface OrderFilters {
  batchId?: string;
  search?: string;
  status?: PaymentStatus | 'owing';
  hasPromise?: boolean;
  pendingDelivery?: boolean;
  sort?: 'name' | 'collection';
}

export interface GridRow {
  garmentTypeId: string;
  colorId: string;
  kids: boolean;
  counts: Record<string, number>;
  total: number;
}

/**
 * remitted: already passed on to the supplier.
 * ready: collected money covers it, but it was not passed on yet.
 * short: collected money does not cover it yet.
 */
export type InstallmentStatus = 'remitted' | 'ready' | 'short';

export interface InstallmentCoverage {
  number: number;
  dueOn: string;
  amountCents: number;
  status: InstallmentStatus;
  /** How much is still to be passed on for this installment. */
  missingCents: number;
}

export interface Remittance {
  id: string;
  batchId: string;
  amountCents: number;
  paidOn: string;
  note: string | null;
  registeredBy: UserRef;
  createdAt: string;
  voided: Cancellation | null;
}

export interface Summary {
  batchId: string | null;
  people: { paid: number; partial: number; unpaid: number };
  money: { soldCents: number; paidCents: number; dueCents: number; creditCents: number; remittedCents: number };
  items: { sold: number; delivered: number };
  installments: InstallmentCoverage[];
  remittances: Remittance[];
  /** Public orders still waiting for confirmation: kept out of every number above (RN-40). */
  pendingRequests: { orders: number; items: number; totalCents: number };
  grid: { rows: GridRow[]; total: number };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
    details?: unknown;
  };
}

/** What PUT /campaigns/current accepts: the logo has its own endpoints. */
export type CampaignInput = Omit<Campaign, 'currentBatchId' | 'branding'> & { branding: Omit<Branding, 'logoUrl'> };

// --- Public order page (no login) -------------------------------------------

/** open: taking orders · disabled: turned off by the admin · closed: no batch open today. */
export type SelfOrderStatus = 'open' | 'disabled' | 'closed';

/** Only what the public page needs: no people, no money totals, no internal ids beyond the catalog. */
export interface PublicCampaign extends Catalog {
  slug: string;
  name: string;
  branding: Pick<Branding, 'organizationName' | 'logoUrl'>;
  status: SelfOrderStatus;
  /** The open batch, when status is open. */
  batch: Pick<Batch, 'id' | 'number' | 'endsOn' | 'prices'> | null;
  maxItems: number;
  pix: PixSettings | null;
  whatsAppPhone: string | null;
  /** Invisible anti-bot check; null when the server has no key configured. */
  antiBot: { provider: 'turnstile'; siteKey: string } | null;
}

export interface SelfOrderInput {
  name: string;
  phone: string;
  items: NewItem[];
  consent: boolean;
  /** Honeypot: people never see this field, so it must arrive empty. */
  website: string;
  antiBotToken: string | null;
}

export interface PricedItem extends NewItem {
  amountCents: number;
}

export interface SelfOrderReceipt {
  code: string;
  name: string;
  batchNumber: number;
  items: PricedItem[];
  totalCents: number;
}

// --- Orders waiting for confirmation -----------------------------------------

export type OrderRequestStatus = 'pending' | 'confirmed' | 'declined';

export interface OrderRequest {
  id: string;
  code: string;
  name: string;
  phone: string;
  batch: { id: string; number: number; endsOn: string };
  items: PricedItem[];
  totalCents: number;
  createdAt: string;
  status: OrderRequestStatus;
  /** People who may be the same person (RN-05); only while pending. */
  matches: DuplicateMatch[];
  decision: { at: string; by: UserRef; orderId: string | null; reason: string | null } | null;
}

/** One page of the queue. `total` counts every pending request, not just this page. */
export interface OrderRequestPage {
  items: OrderRequest[];
  nextCursor: string | null;
  total: number;
}

export interface ConfirmedRequest {
  request: OrderRequest;
  /** The order that received the items: new, or one the person already had in the batch. */
  order: OrderDetail;
  /** Total and balance of that order, for the confirmation message (RN-43). */
  finalOrder: { id: string; totalCents: number; dueCents: number };
}

/** A team account as the admin sees it on the Users screen. */
export interface ManagedUser extends User {
  active: boolean;
}

export interface NewUserInput {
  name: string;
  email: string;
  role: Role;
  password: string;
}

export interface UserChanges {
  name?: string;
  role?: Role;
  active?: boolean;
  password?: string;
}
