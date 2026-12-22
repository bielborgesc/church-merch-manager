import { useState, type ReactNode } from 'react';
import type { Batch, Catalog, NewItem } from '../../api/types';
import { priceFor } from '../../lib/catalog';
import { formatMoneyShort } from '../../lib/money';

interface ItemPickerProps {
  campaign: Catalog;
  batch: Pick<Batch, 'prices'>;
  items: NewItem[];
  onAdd: (item: NewItem) => void;
}

/**
 * Type → color → size, all big taps. Tapping a size adds the item and keeps type
 * and color, so a family order of four shirts is four taps.
 */
export function ItemPicker({ campaign, batch, items, onAdd }: ItemPickerProps) {
  const types = campaign.garmentTypes.filter((type) => type.active);
  const colors = campaign.colors.filter((color) => color.active);
  const [typeId, setTypeId] = useState(types[0]?.id ?? '');
  const [colorId, setColorId] = useState<string | null>(colors.length === 1 ? colors[0].id : null);
  const [kids, setKids] = useState(false);
  const type = types.find((row) => row.id === typeId);
  const showKids = kids && Boolean(type?.allowsKids);
  const sizes = showKids ? campaign.kidsSizes : campaign.adultSizes;

  function countOf(size: string) {
    return items.filter(
      (item) => item.garmentTypeId === typeId && item.colorId === colorId && item.size === size && item.kids === showKids,
    ).length;
  }

  function add(size: string) {
    if (!colorId) return;
    onAdd({ garmentTypeId: typeId, colorId, size, kids: showKids, forWhom: null });
    navigator.vibrate?.(8);
  }

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 px-1 text-[15px] font-semibold text-muted">Modelo</legend>
        <div className="grid grid-cols-3 gap-2">
          {types.map((row) => (
            <ChoiceButton key={row.id} selected={row.id === typeId} onClick={() => setTypeId(row.id)}>
              <span className="block text-[17px] font-semibold">{row.name}</span>
              <span className="block text-[14px] opacity-80 tabular">{formatMoneyShort(priceFor(batch, row.id))}</span>
            </ChoiceButton>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 px-1 text-[15px] font-semibold text-muted">Cor</legend>
        <div className="grid grid-cols-2 gap-2">
          {colors.map((row) => (
            <ChoiceButton key={row.id} selected={row.id === colorId} onClick={() => setColorId(row.id)}>
              <span className="flex items-center justify-center gap-2.5">
                <span
                  aria-hidden
                  className="size-6 shrink-0 rounded-full ring-1 ring-black/10 ring-inset"
                  style={{ backgroundColor: row.hex }}
                />
                <span className="text-[17px] font-semibold">{row.name}</span>
              </span>
            </ChoiceButton>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <div className="mb-2 flex items-center justify-between gap-3 px-1">
          <legend className="text-[15px] font-semibold text-muted">Tamanho</legend>
          {type?.allowsKids && (
            <div role="radiogroup" aria-label="Faixa de tamanho" className="flex rounded-xl bg-fill p-1">
              {[false, true].map((option) => (
                <button
                  key={String(option)}
                  type="button"
                  role="radio"
                  aria-checked={showKids === option}
                  onClick={() => setKids(option)}
                  className={`min-h-9 rounded-lg px-3.5 text-[15px] font-semibold transition-colors ${
                    showKids === option ? 'bg-surface text-ink shadow-raised' : 'text-muted'
                  }`}
                >
                  {option ? 'Infantil' : 'Adulto'}
                </button>
              ))}
            </div>
          )}
        </div>
        {!colorId && <p className="mb-2 px-1 text-[14px] text-muted">Escolha a cor para liberar os tamanhos.</p>}
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-9 lg:grid-cols-5 xl:grid-cols-9">
          {sizes.map((size) => {
            const count = countOf(size);
            return (
              <button
                key={size}
                type="button"
                disabled={!colorId}
                onClick={() => add(size)}
                aria-label={`Adicionar tamanho ${showKids ? `${size} anos` : size}`}
                className="relative grid h-14 place-items-center rounded-xl border border-line bg-surface text-[17px] font-semibold tabular transition-[transform,background-color] duration-100 active:scale-[0.94] active:bg-brand-soft disabled:opacity-40 disabled:active:scale-100"
              >
                {size}
                {count > 0 && (
                  <span aria-hidden className="absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-ink text-[13px] font-bold text-bg">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

function ChoiceButton({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-[60px] rounded-2xl border px-2 py-2 text-center transition-[transform,background-color,border-color] duration-150 active:scale-[0.97] ${
        selected ? 'border-brand bg-brand text-on-brand' : 'border-line bg-surface text-ink hover:border-fill-strong'
      }`}
    >
      {children}
    </button>
  );
}
