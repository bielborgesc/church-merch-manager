import { Injectable } from '@nestjs/common';
import { assertNoFieldErrors, DomainError } from '../../../shared/domain/domain-error.js';
import { batchLabel, type Campaign } from '../domain/campaign.js';
import { findBatchOverlap, findRemovedInUse, reviewCampaignInput, type CampaignInput, type InUseItem } from '../domain/campaign-input.js';
import { noActiveCampaign } from './campaign-errors.js';
import { CampaignRepository } from './ports/campaign-repository.js';

/** PUT /campaigns/current: the settings screen saves everything at once. */
@Injectable()
export class SaveCampaignUseCase {
  constructor(private readonly campaigns: CampaignRepository) {}

  async execute(received: CampaignInput): Promise<Campaign> {
    const campaignId = await this.campaigns.transaction(async (tx) => {
      const current = await tx.lockActive();
      if (!current) throw noActiveCampaign();

      const { input, fields } = reviewCampaignInput(received, current);
      assertNoFieldErrors(fields);

      const overlap = findBatchOverlap(input.batches);
      if (overlap) {
        const [first, second] = overlap.map((batch) => batchLabel(batch.number));
        throw new DomainError('unprocessable', 'BATCH_OVERLAP', `${first} e ${second} têm datas que se sobrepõem.`);
      }

      const inUse = findRemovedInUse(current, input, await tx.usage(current.id));
      if (inUse.length > 0) {
        throw new DomainError('conflict', 'IN_USE', inUseMessage(inUse), { items: inUse.map((item) => item.id) });
      }

      // The unique index is the last word; this check gives the friendly answer.
      if (await tx.isSlugTaken(input.selfOrder.slug, current.id)) {
        throw new DomainError('conflict', 'SLUG_IN_USE', 'Outra campanha já usa este endereço. Escolha outro.');
      }

      await tx.replace(current.id, input);
      return current.id;
    });
    const saved = await this.campaigns.findActive();
    if (saved?.id !== campaignId) throw noActiveCampaign();
    return saved;
  }
}

/** RN-02: deactivating is offered only for what can be deactivated (not batches). */
function inUseMessage(items: readonly InUseItem[]): string {
  const names = (rows: readonly InUseItem[]) => rows.map((item) => item.name).join(', ');
  const deactivatable = items.filter((item) => item.canDeactivate);
  const batches = items.filter((item) => !item.canDeactivate);
  return [
    deactivatable.length > 0 ? `${names(deactivatable)} já tem peças vendidas. Desative em vez de remover.` : '',
    batches.length > 0 ? `${names(batches)} já tem pedidos ou repasses e não pode ser removido.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}
