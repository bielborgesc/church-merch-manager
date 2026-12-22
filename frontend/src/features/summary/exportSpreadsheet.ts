import writeXlsxFile, { type Cell, type Row } from 'write-excel-file/browser';
import type { Campaign, OrderSummary, PaymentStatus, Summary } from '../../api/types';
import { activeItems, batchLabel, colorOf, garmentTypeName } from '../../lib/catalog';
import { formatPhone } from '../../lib/phone';

// Two sheets: one line per item (for pickup and checking) and the size grid
// (for the supplier). The library only writes files; nothing is parsed here.

const STATUS_LABEL: Record<PaymentStatus, string> = { paid: 'Pago', partial: 'Parcial', unpaid: 'Não pago' };

/**
 * Names and notes are typed by people, some on the public page. Every cell is written as
 * text, and a value that starts like a formula gets an apostrophe in front, so it stays
 * text even if someone saves the sheet as CSV and opens it again.
 */
function text(value: string): Cell {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return { value: safe, type: String };
}

function header(labels: string[]): Row {
  return labels.map((label) => ({ value: label, type: String, fontWeight: 'bold' }));
}

function itemsSheet(campaign: Campaign, orders: OrderSummary[]): Row[] {
  const rows = [...orders]
    .sort((a, b) => a.person.name.localeCompare(b.person.name, 'pt-BR'))
    .flatMap((order) =>
      activeItems(order.items).map((item): Row => [
        text(order.person.name),
        text(formatPhone(order.person.phone)),
        text(batchLabel(order.batch.number)),
        text(garmentTypeName(campaign, item.garmentTypeId)),
        text(colorOf(campaign, item.colorId)?.name ?? ''),
        text(item.kids ? `${item.size} anos` : item.size),
        text(item.forWhom ?? ''),
        { value: item.amountCents / 100, type: Number, format: '#,##0.00' },
        text(STATUS_LABEL[order.totals.status]),
        text(item.delivery ? 'Sim' : 'Não'),
        text(item.delivery?.pickedUpBy ?? ''),
        text(item.delivery ? new Date(item.delivery.deliveredAt).toLocaleDateString('pt-BR') : ''),
      ]),
    );
  return [
    header(['Nome', 'Telefone', 'Lote', 'Modelo', 'Cor', 'Tamanho', 'Para quem', 'Valor', 'Pagamento', 'Entregue', 'Retirado por', 'Data da entrega']),
    ...rows,
  ];
}

function gridSheet(campaign: Campaign, summary: Summary): Row[] {
  const rows = summary.grid.rows.flatMap((row) =>
    Object.entries(row.counts).map(([size, count]): Row => [
      text(garmentTypeName(campaign, row.garmentTypeId)),
      text(colorOf(campaign, row.colorId)?.name ?? ''),
      text(row.kids ? 'Infantil' : 'Adulto'),
      text(size),
      { value: count, type: Number },
    ]),
  );
  return [
    header(['Modelo', 'Cor', 'Faixa', 'Tamanho', 'Quantidade']),
    ...rows,
    [],
    [{ value: 'TOTAL', type: String, fontWeight: 'bold' }, null, null, null, { value: summary.grid.total, type: Number, fontWeight: 'bold' }],
  ];
}

const widths = (characters: number[]) => characters.map((width) => ({ width }));

export async function exportSpreadsheet(campaign: Campaign, orders: OrderSummary[], summary: Summary, fileLabel: string): Promise<void> {
  const date = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
  await writeXlsxFile([
    { sheet: 'Peças', data: itemsSheet(campaign, orders), columns: widths([28, 16, 8, 10, 10, 9, 16, 8, 10, 9, 20, 14]) },
    { sheet: 'Grade', data: gridSheet(campaign, summary), columns: widths([12, 10, 10, 10, 12]) },
  ]).toFile(`${campaign.name.replace(/\s+/g, '_')}_${fileLabel}_${date}.xlsx`);
}
