import { DomainError, notFound } from '../../../shared/domain/domain-error.js';

/** Same answer for a slug that never existed and for an old one (contract, section 10). */
export const linkNotFound = () => notFound('Link não encontrado.');

export const selfOrderClosed = () =>
  new DomainError('conflict', 'SELF_ORDER_CLOSED', 'Os pedidos pelo link não estão abertos agora.');

/** Generic on purpose: the message never says which limit was reached. */
export const tooManyOrders = () =>
  new DomainError('rate_limited', 'TOO_MANY_ATTEMPTS', 'Muitos envios seguidos. Tente de novo mais tarde.');

/** Generic too: it does not tell how many orders are waiting. */
export const tooManyPending = () =>
  new DomainError('rate_limited', 'TOO_MANY_PENDING', 'Não conseguimos receber pedidos agora. Tente de novo mais tarde.');

export const antiBotFailed = () =>
  new DomainError('validation', 'ANTI_BOT_FAILED', 'Não conseguimos confirmar o envio. Recarregue a página e tente de novo.');

export const requestNotFound = () => notFound('Pedido não encontrado.');
