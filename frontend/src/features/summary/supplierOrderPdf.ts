import jsPDF from 'jspdf';
import autoTable, { type CellDef, type RowInput } from 'jspdf-autotable';
import { apiFileUrl } from '../../api/client';
import type { Batch, Campaign, GridRow } from '../../api/types';
import { priceFor } from '../../lib/catalog';
import { formatDayMonth } from '../../lib/dates';
import { formatMoney } from '../../lib/money';

// Supplier order form: one table for adult sizes and one for kids sizes, rows by
// type and color, counts per size (RN-27). Logo, titles and congregation come
// from the campaign, so nothing about a specific group lives in the code.

type Rgb = [number, number, number];
const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];
const RED: Rgb = [196, 30, 58];

const MARGIN = 10;
const USABLE_WIDTH = 190; // A4 width minus both margins
const COL_TYPE = 25;
const COL_COLOR = 16;
const COL_TOTAL = 14;

interface SupplierOrderInput {
  campaign: Campaign;
  batch: Batch;
  rows: GridRow[];
  responsible: string;
}

/** Draws the logo on a canvas: jsPDF reads PNG and JPEG, and the logo may be WebP. */
function loadImage(src: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d')?.drawImage(image, 0, 0);
      resolve(canvas);
    };
    image.onerror = reject;
    // The logo may come from the API on another address: without CORS the canvas
    // would be "tainted" and could not be read into the PDF.
    image.crossOrigin = 'anonymous';
    image.src = apiFileUrl(src);
  });
}

function countCell(count: number): CellDef {
  return { content: count > 0 ? String(count) : '', styles: { halign: 'center' } };
}

/** Rows "type × color" for one size range, with the type cell spanning its colors. */
function buildBody(campaign: Campaign, rows: GridRow[], sizes: string[], kids: boolean): RowInput[] {
  const types = campaign.garmentTypes.filter((type) => type.active && (!kids || type.allowsKids));
  const colors = campaign.colors.filter((color) => color.active);
  const body: RowInput[] = [];

  for (const type of types) {
    colors.forEach((color, colorIndex) => {
      const row = rows.find((candidate) => candidate.garmentTypeId === type.id && candidate.colorId === color.id && candidate.kids === kids);
      const counts = sizes.map((size) => countCell(row?.counts[size] ?? 0));
      const total: CellDef = { content: row?.total ? String(row.total) : '', styles: { halign: 'center', fontStyle: 'bold' } };
      const typeCell: CellDef = { content: type.name, rowSpan: colors.length, styles: { valign: 'middle', halign: 'left' } };
      body.push(colorIndex === 0 ? [typeCell, { content: color.name }, ...counts, total] : [{ content: color.name }, ...counts, total]);
    });
  }
  return body;
}

function sizeColumnStyles(sizes: string[]) {
  const sizeWidth = (USABLE_WIDTH - COL_TYPE - COL_COLOR - COL_TOTAL) / sizes.length;
  const styles: Record<number, { cellWidth: number; halign?: 'center' }> = { 0: { cellWidth: COL_TYPE }, 1: { cellWidth: COL_COLOR } };
  sizes.forEach((_, index) => (styles[index + 2] = { cellWidth: sizeWidth, halign: 'center' }));
  styles[sizes.length + 2] = { cellWidth: COL_TOTAL, halign: 'center' };
  return styles;
}

function lastTableEnd(doc: jsPDF): number {
  return (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

export async function generateSupplierOrderPdf({ campaign, batch, rows, responsible }: SupplierOrderInput): Promise<void> {
  const { branding } = campaign;
  const logo = branding.logoUrl ? await loadImage(branding.logoUrl).catch(() => null) : null;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Header: logo (when the campaign has one), title, batch box.
  doc.setDrawColor(...BLACK);
  doc.setLineWidth(0.5);
  if (logo) {
    doc.rect(MARGIN, 8, 28, 24);
    const scale = Math.min(27 / logo.width, 23 / logo.height);
    const width = logo.width * scale;
    const height = logo.height * scale;
    doc.addImage(logo, 'PNG', MARGIN + 0.5 + (27 - width) / 2, 8.5 + (23 - height) / 2, width, height);
  }

  const batchBoxX = 210 - MARGIN - 35;
  doc.rect(batchBoxX, 8, 35, 24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...BLACK);
  doc.text(`${batch.number}º LOTE`, batchBoxX + 17.5, 18, { align: 'center' });
  doc.setFontSize(9);
  doc.text(`( ${formatDayMonth(batch.startsOn)} a ${formatDayMonth(batch.endsOn)} )`, batchBoxX + 17.5, 25, { align: 'center' });

  const titleLeft = logo ? MARGIN + 30 : MARGIN;
  const centerX = (titleLeft + batchBoxX - 2) / 2;
  doc.setFontSize(10);
  doc.text(branding.pdfTitle.toUpperCase(), centerX, 15, { align: 'center' });
  doc.setFontSize(12);
  doc.setTextColor(...RED);
  doc.text(branding.organizationName.toUpperCase(), centerX, 22, { align: 'center' });
  doc.setFontSize(10);
  doc.setTextColor(...BLACK);
  doc.text(campaign.name, centerX, 28, { align: 'center' });

  doc.setFontSize(11);
  if (branding.congregation) doc.text(`CONGREGAÇÃO: ${branding.congregation}`, MARGIN, 38);
  doc.text(`RESPONSÁVEL: ${responsible}`, 210 - MARGIN, 38, { align: 'right' });
  doc.setLineWidth(0.4);
  doc.line(MARGIN, 41, 200, 41);

  const headStyle = {
    fillColor: WHITE,
    textColor: BLACK,
    fontStyle: 'bold' as const,
    lineWidth: 0.3,
    lineColor: BLACK,
    halign: 'center' as const,
    valign: 'middle' as const,
  };
  const tableStyles = { fontSize: 8, cellPadding: 2.5, lineWidth: 0.3, lineColor: BLACK, textColor: BLACK, valign: 'middle' as const };

  autoTable(doc, {
    startY: 43,
    margin: { left: MARGIN, right: MARGIN },
    head: [
      [
        { content: 'Modelo', rowSpan: 2, styles: headStyle },
        { content: 'Cor', rowSpan: 2, styles: headStyle },
        { content: 'Tamanhos', colSpan: campaign.adultSizes.length, styles: headStyle },
        { content: 'QTDE\nTOTAL', rowSpan: 2, styles: headStyle },
      ],
      campaign.adultSizes.map((size) => ({ content: size, styles: headStyle })),
    ],
    body: buildBody(campaign, rows, campaign.adultSizes, false),
    theme: 'grid',
    styles: tableStyles,
    columnStyles: sizeColumnStyles(campaign.adultSizes),
  });

  autoTable(doc, {
    startY: lastTableEnd(doc) + 4,
    margin: { left: MARGIN, right: MARGIN },
    head: [
      [
        { content: 'Modelo Infantil', styles: headStyle },
        { content: 'Cor', styles: headStyle },
        ...campaign.kidsSizes.map((size) => ({ content: size, styles: headStyle })),
        { content: 'QTDE\nTOTAL', styles: headStyle },
      ],
    ],
    body: buildBody(campaign, rows, campaign.kidsSizes, true),
    theme: 'grid',
    styles: tableStyles,
    columnStyles: sizeColumnStyles(campaign.kidsSizes),
  });

  // Prices of this batch, as printed on the paper form.
  const priceRows: RowInput[] = campaign.garmentTypes
    .filter((type) => type.active)
    .map((type, index, all) => {
      const cells: CellDef[] = [
        { content: type.name, styles: { halign: 'center' } },
        { content: formatMoney(priceFor(batch, type.id)), styles: { halign: 'center', fontStyle: 'bold' } },
      ];
      return index === 0
        ? [{ content: 'Valores', rowSpan: all.length, styles: { valign: 'middle', halign: 'center', fontStyle: 'bold', fontSize: 11 } }, ...cells]
        : cells;
    });

  autoTable(doc, {
    startY: lastTableEnd(doc) + 5,
    margin: { left: MARGIN, right: 115 },
    body: priceRows,
    theme: 'grid',
    styles: { ...tableStyles, cellPadding: 3 },
    columnStyles: { 0: { cellWidth: 24 }, 1: { cellWidth: 24 }, 2: { cellWidth: 24 } },
  });

  doc.save(`${campaign.name.replace(/\s+/g, '_')}_${batch.number}lote.pdf`);
}
