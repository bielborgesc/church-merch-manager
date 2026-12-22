import { notFound } from '../../../shared/domain/domain-error.js';

export const orderNotFound = () => notFound('Pedido não encontrado.');
export const itemNotFound = () => notFound('Peça não encontrada.');
export const paymentNotFound = () => notFound('Pagamento não encontrado.');
export const personNotFound = () => notFound('Pessoa não encontrada.');

/** HTTP statuses replayed to a duplicate submission. */
export const STATUS_OK = 200;
export const STATUS_CREATED = 201;
