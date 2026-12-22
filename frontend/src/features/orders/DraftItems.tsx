import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Batch, Catalog, NewItem } from '../../api/types';
import { colorOf, itemLabel, priceFor } from '../../lib/catalog';
import { formatMoneyShort } from '../../lib/money';

interface DraftItemsProps {
  campaign: Catalog;
  batch: Pick<Batch, 'prices'>;
  items: NewItem[];
  onChange: (index: number, item: NewItem) => void;
  onRemove: (index: number) => void;
}

/** Items chosen so far, each with "para quem" and remove. */
export function DraftItems({ campaign, batch, items, onChange, onRemove }: DraftItemsProps) {
  if (items.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-fill-strong px-4 py-6 text-center text-[15px] text-muted">
        Toque no tamanho para adicionar a peça.
      </p>
    );
  }
  return (
    <ul className="overflow-hidden rounded-2xl bg-surface">
      {items.map((item, index) => (
        <DraftItemRow
          key={index}
          campaign={campaign}
          item={item}
          price={priceFor(batch, item.garmentTypeId)}
          onChange={(changed) => onChange(index, changed)}
          onRemove={() => onRemove(index)}
        />
      ))}
    </ul>
  );
}

function DraftItemRow({
  campaign,
  item,
  price,
  onChange,
  onRemove,
}: {
  campaign: Catalog;
  item: NewItem;
  price: number;
  onChange: (item: NewItem) => void;
  onRemove: () => void;
}) {
  const [editingForWhom, setEditingForWhom] = useState(item.forWhom !== null);
  const label = itemLabel(campaign, item);

  return (
    <li className="border-b border-line px-4 py-3 last:border-0 motion-safe:animate-[item-in_260ms_var(--ease-out-ios)]">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="size-5 shrink-0 rounded-full ring-1 ring-black/10 ring-inset"
          style={{ backgroundColor: colorOf(campaign, item.colorId)?.hex }}
        />
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">{label}</span>
          {!editingForWhom && (
            <button
              type="button"
              onClick={() => setEditingForWhom(true)}
              className="-ml-1 min-h-8 rounded px-1 text-[14px] font-medium text-brand dark:text-accent"
            >
              Para outra pessoa?
            </button>
          )}
        </span>
        <span className="text-[16px] tabular">{formatMoneyShort(price)}</span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remover ${label}`}
          className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-danger-soft hover:text-danger active:bg-danger-soft"
        >
          <Trash2 aria-hidden className="size-5" />
        </button>
      </div>
      {editingForWhom && (
        <input
          aria-label={`Para quem é a peça ${label}`}
          placeholder="Para quem é? Ex.: Lucas (filho)"
          autoCapitalize="words"
          maxLength={60}
          autoFocus={item.forWhom === null}
          value={item.forWhom ?? ''}
          onChange={(event) => onChange({ ...item, forWhom: event.target.value })}
          className="mt-2 h-11 w-full rounded-xl bg-fill px-3 text-ink outline-none placeholder:text-muted focus:ring-2 focus:ring-brand/40"
        />
      )}
    </li>
  );
}
