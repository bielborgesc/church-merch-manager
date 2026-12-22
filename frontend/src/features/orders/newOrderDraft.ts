import type { Campaign, NewItem } from '../../api/types';
import { clearDraft, readDraft, writeDraft } from '../../lib/drafts';
import type { PersonChoice } from './PersonPicker';

/** What "Novo pedido" keeps across a reload (RN: never in localStorage). */
export interface NewOrderDraft {
  person: PersonChoice | null;
  batchId: string | undefined;
  items: NewItem[];
}

const DRAFT_NAME = 'new-order';

/** The campaign may have changed since the draft was written: drop what no longer exists. */
export function loadNewOrderDraft(campaign: Campaign): NewOrderDraft | null {
  const draft = readDraft<NewOrderDraft>(DRAFT_NAME);
  if (!draft) return null;
  const items = (draft.items ?? []).filter(
    (item) =>
      campaign.garmentTypes.some((type) => type.id === item.garmentTypeId && type.active) &&
      campaign.colors.some((color) => color.id === item.colorId && color.active),
  );
  const batchId = campaign.batches.some((batch) => batch.id === draft.batchId) ? draft.batchId : undefined;
  if (!draft.person && items.length === 0) return null;
  return { person: draft.person ?? null, batchId, items };
}

export function saveNewOrderDraft(draft: NewOrderDraft) {
  if (!draft.person && draft.items.length === 0) clearDraft(DRAFT_NAME);
  else writeDraft(DRAFT_NAME, draft);
}

export function discardNewOrderDraft() {
  clearDraft(DRAFT_NAME);
}
