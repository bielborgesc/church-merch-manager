import { DomainError } from '../../../shared/domain/domain-error.js';

export const noActiveCampaign = () =>
  new DomainError('not_found', 'NO_ACTIVE_CAMPAIGN', 'Nenhuma campanha ativa. Peça para a administração configurar.');
