import { api, toQuery } from './client';
import type {
  ConfirmedRequest,
  OrderRequest,
  OrderRequestPage,
  PublicCampaign,
  SelfOrderInput,
  SelfOrderReceipt,
  AuthResponse,
  Campaign,
  CampaignInput,
  NewItem,
  OrderDetail,
  OrderFilters,
  OrderSummary,
  PaymentMethod,
  Person,
  Summary,
  User,
  ManagedUser,
  NewUserInput,
  UserChanges,
} from './types';

// One function per endpoint of docs/contrato-api.md, in the same order.

export const authApi = {
  login: (email: string, password: string) =>
    api<AuthResponse>('/auth/login', { method: 'POST', body: { email, password } }),
  logout: () => api<void>('/auth/logout', { method: 'POST' }),
  me: () => api<User>('/me'),
};

export const campaignApi = {
  current: () => api<Campaign>('/campaigns/current'),
  save: (campaign: CampaignInput) => api<Campaign>('/campaigns/current', { method: 'PUT', body: campaign }),
  uploadLogo: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api<Campaign>('/campaigns/current/logo', { method: 'PUT', body: form });
  },
  removeLogo: () => api<Campaign>('/campaigns/current/logo', { method: 'DELETE' }),
};

export const peopleApi = {
  search: (search: string) => api<Person[]>(`/people${toQuery({ search })}`),
  create: (input: { name: string; phone: string | null; confirmDuplicate: boolean }, idempotencyKey: string) =>
    api<Person>('/people', { method: 'POST', body: input, idempotencyKey }),
};

export const ordersApi = {
  list: (filters: OrderFilters) => api<OrderSummary[]>(`/orders${toQuery({ ...filters })}`),
  get: (id: string) => api<OrderDetail>(`/orders/${id}`),
  create: (input: { personId: string; batchId: string | null; note: string | null; items: NewItem[] }, idempotencyKey: string) =>
    api<OrderDetail>('/orders', { method: 'POST', body: input, idempotencyKey }),
  cancelItem: (itemId: string, reason: string | null) =>
    api<OrderDetail>(`/items/${itemId}/cancel`, { method: 'POST', body: { reason } }),
  transferItem: (itemId: string, personId: string) =>
    api<{ from: OrderDetail; to: OrderDetail }>(`/items/${itemId}/transfer`, { method: 'POST', body: { personId } }),
  setPromise: (orderId: string, dueOn: string, note: string | null) =>
    api<OrderDetail>(`/orders/${orderId}/promise`, { method: 'PUT', body: { dueOn, note } }),
  clearPromise: (orderId: string) => api<OrderDetail>(`/orders/${orderId}/promise`, { method: 'DELETE' }),
};

export const paymentsApi = {
  create: (
    orderId: string,
    input: { amountCents: number; paidOn: string; method: PaymentMethod; note: string | null },
    idempotencyKey: string,
  ) => api<OrderDetail>(`/orders/${orderId}/payments`, { method: 'POST', body: input, idempotencyKey }),
  void: (paymentId: string, reason: string | null) =>
    api<OrderDetail>(`/payments/${paymentId}/void`, { method: 'POST', body: { reason } }),
};

export const deliveriesApi = {
  deliver: (orderId: string, itemIds: string[], pickedUpBy: string, idempotencyKey: string) =>
    api<OrderDetail>(`/orders/${orderId}/deliveries`, { method: 'POST', body: { itemIds, pickedUpBy }, idempotencyKey }),
  undo: (itemId: string) => api<OrderDetail>(`/items/${itemId}/delivery`, { method: 'DELETE' }),
};

export const summaryApi = {
  get: (batchId: string | null) => api<Summary>(`/summary${toQuery({ batchId: batchId ?? undefined })}`),
};

export const remittancesApi = {
  create: (batchId: string, input: { amountCents: number; paidOn: string; note: string | null }, idempotencyKey: string) =>
    api<Summary>(`/batches/${batchId}/remittances`, { method: 'POST', body: input, idempotencyKey }),
  void: (remittanceId: string, reason: string | null) =>
    api<Summary>(`/remittances/${remittanceId}/void`, { method: 'POST', body: { reason } }),
};

/** Public order page: no login (RN-36 to RN-39). */
export const publicApi = {
  campaign: (slug: string) => api<PublicCampaign>(`/public/campaigns/${encodeURIComponent(slug)}`),
  order: (slug: string, input: SelfOrderInput, idempotencyKey: string) =>
    api<SelfOrderReceipt>(`/public/campaigns/${encodeURIComponent(slug)}/orders`, {
      method: 'POST',
      body: input,
      idempotencyKey,
    }),
};

export const PENDING_PAGE_SIZE = 50;

/** Orders made on the public page, waiting for the team (RN-40 to RN-42). */
export const orderRequestsApi = {
  pending: (cursor: string | null) =>
    api<OrderRequestPage>(`/order-requests${toQuery({ status: 'pending', limit: PENDING_PAGE_SIZE, cursor: cursor ?? undefined })}`),
  confirm: (id: string, personId: string | null, idempotencyKey: string) =>
    api<ConfirmedRequest>(`/order-requests/${id}/confirm`, { method: 'POST', body: { personId }, idempotencyKey }),
  decline: (id: string, reason: string | null) =>
    api<OrderRequest>(`/order-requests/${id}/decline`, { method: 'POST', body: { reason } }),
};

/** Team accounts. Admin only. */
export const usersApi = {
  list: () => api<ManagedUser[]>('/users'),
  create: (input: NewUserInput) => api<ManagedUser>('/users', { method: 'POST', body: input }),
  update: (id: string, changes: UserChanges) => api<ManagedUser>(`/users/${id}`, { method: 'PATCH', body: changes }),
};
