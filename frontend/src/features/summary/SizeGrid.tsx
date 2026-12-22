import type { Campaign, GridRow } from '../../api/types';
import { colorOf, garmentTypeName } from '../../lib/catalog';

interface SizeGridProps {
  campaign: Campaign;
  rows: GridRow[];
  kids: boolean;
}

/** Type × color × size counts. Scrolls sideways on phones with the first column pinned. */
export function SizeGrid({ campaign, rows, kids }: SizeGridProps) {
  const sizes = kids ? campaign.kidsSizes : campaign.adultSizes;
  const visibleRows = rows.filter((row) => row.kids === kids);
  if (visibleRows.length === 0) return null;

  const columnTotal = (size: string) => visibleRows.reduce((sum, row) => sum + (row.counts[size] ?? 0), 0);
  const grandTotal = visibleRows.reduce((sum, row) => sum + row.total, 0);

  return (
    <div className="overflow-x-auto overscroll-x-contain rounded-2xl bg-surface [scrollbar-width:thin]">
      <table className="w-full border-collapse text-[15px] tabular">
        <caption className="sr-only">{kids ? 'Grade infantil' : 'Grade adulto'}</caption>
        <thead>
          <tr className="border-b border-line text-[13px] text-muted">
            <th scope="col" className="sticky left-0 z-10 bg-surface px-4 py-3 text-left font-semibold">
              {kids ? 'Infantil' : 'Adulto'}
            </th>
            {sizes.map((size) => (
              <th key={size} scope="col" className="min-w-11 px-1 py-3 text-center font-semibold">
                {size}
              </th>
            ))}
            <th scope="col" className="px-4 py-3 text-right font-semibold">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((row) => (
            <tr key={`${row.garmentTypeId}-${row.colorId}`} className="border-b border-line">
              <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-3 text-left font-semibold whitespace-nowrap">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className="size-3.5 shrink-0 rounded-full ring-1 ring-black/10 ring-inset"
                    style={{ backgroundColor: colorOf(campaign, row.colorId)?.hex }}
                  />
                  {garmentTypeName(campaign, row.garmentTypeId)} {colorOf(campaign, row.colorId)?.name.toLowerCase()}
                </span>
              </th>
              {sizes.map((size) => (
                <td key={size} className={`px-1 py-3 text-center ${row.counts[size] ? 'font-semibold' : 'text-muted/50'}`}>
                  {row.counts[size] ?? '·'}
                </td>
              ))}
              <td className="px-4 py-3 text-right font-bold">{row.total}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="text-muted">
            <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-3 text-left font-semibold">
              Total
            </th>
            {sizes.map((size) => (
              <td key={size} className="px-1 py-3 text-center">
                {columnTotal(size) || '·'}
              </td>
            ))}
            <td className="px-4 py-3 text-right font-bold text-ink">{grandTotal}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
