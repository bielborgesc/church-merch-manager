import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../../../generated/prisma/client.js';
import { fromDbDate, toDbDate } from '../../../shared/prisma/dates.js';
import { PrismaService, type PrismaTransaction } from '../../../shared/prisma/prisma.service.js';
import { CampaignRepository, type CampaignTransaction } from '../application/ports/campaign-repository.js';
import type { Campaign } from '../domain/campaign.js';
import { isTemporaryId, type CampaignInput, type CampaignUsage } from '../domain/campaign-input.js';

const CAMPAIGN_INCLUDE = {
  garmentTypes: { orderBy: { position: 'asc' } },
  colors: { orderBy: { position: 'asc' } },
  batches: {
    orderBy: { position: 'asc' },
    include: { prices: true, installments: { orderBy: { number: 'asc' } } },
  },
} satisfies Prisma.CampaignInclude;

type CampaignRow = Prisma.CampaignGetPayload<{ include: typeof CAMPAIGN_INCLUDE }>;

function toCampaign(row: CampaignRow): Campaign {
  const typeOrder = row.garmentTypes.map((type) => type.id);
  return {
    id: row.id,
    name: row.name,
    year: row.year,
    branding: {
      organizationName: row.organizationName,
      congregation: row.congregation,
      logoFileName: row.logoFileName,
      pdfTitle: row.pdfTitle,
    },
    pix:
      row.pixKeyType && row.pixKey && row.pixHolder
        ? { keyType: row.pixKeyType, key: row.pixKey, holder: row.pixHolder, bank: row.pixBank }
        : null,
    chargeMessageTemplate: row.chargeMessageTemplate,
    selfOrder: { enabled: row.selfOrderEnabled, slug: row.selfOrderSlug, whatsAppPhone: row.selfOrderPhone },
    confirmationMessageTemplate: row.confirmationMessageTemplate,
    garmentTypes: row.garmentTypes.map(({ id, name, allowsKids, active }) => ({ id, name, allowsKids, active })),
    colors: row.colors.map(({ id, name, hex, active }) => ({ id, name, hex, active })),
    adultSizes: row.adultSizes,
    kidsSizes: row.kidsSizes,
    batches: row.batches.map((batch) => ({
      id: batch.id,
      number: batch.number,
      startsOn: fromDbDate(batch.startsOn),
      endsOn: fromDbDate(batch.endsOn),
      prices: batch.prices
        .map(({ garmentTypeId, amountCents }) => ({ garmentTypeId, amountCents }))
        .sort((a, b) => typeOrder.indexOf(a.garmentTypeId) - typeOrder.indexOf(b.garmentTypeId)),
      installments: batch.installments.map(({ number, dueOn, amountCents }) => ({
        number,
        dueOn: fromDbDate(dueOn),
        amountCents,
      })),
    })),
  };
}

function scalarFields(input: CampaignInput) {
  return {
    name: input.name,
    year: input.year,
    organizationName: input.branding.organizationName,
    congregation: input.branding.congregation,
    pdfTitle: input.branding.pdfTitle,
    pixKeyType: input.pix?.keyType ?? null,
    pixKey: input.pix?.key ?? null,
    pixHolder: input.pix?.holder ?? null,
    pixBank: input.pix?.bank ?? null,
    chargeMessageTemplate: input.chargeMessageTemplate,
    selfOrderEnabled: input.selfOrder.enabled,
    selfOrderSlug: input.selfOrder.slug,
    selfOrderPhone: input.selfOrder.whatsAppPhone,
    confirmationMessageTemplate: input.confirmationMessageTemplate,
    adultSizes: input.adultSizes,
    kidsSizes: input.kidsSizes,
  };
}

@Injectable()
export class PrismaCampaignRepository extends CampaignRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findActive(): Promise<Campaign | null> {
    const row = await this.prisma.campaign.findFirst({ where: { active: true }, include: CAMPAIGN_INCLUDE });
    return row ? toCampaign(row) : null;
  }

  create(input: CampaignInput): Promise<Campaign> {
    return this.prisma.$transaction(async (tx) => {
      const { id } = await tx.campaign.create({ data: { ...scalarFields(input), active: true } });
      await replaceCatalog(tx, id, input);
      return toCampaign(await tx.campaign.findUniqueOrThrow({ where: { id }, include: CAMPAIGN_INCLUDE }));
    });
  }

  transaction<T>(work: (tx: CampaignTransaction) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => work(campaignTransaction(tx)));
  }
}

function campaignTransaction(tx: PrismaTransaction): CampaignTransaction {
  return {
    async lockActive() {
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM campaigns WHERE active FOR UPDATE`;
      const id = locked[0]?.id;
      if (!id) return null;
      return toCampaign(await tx.campaign.findUniqueOrThrow({ where: { id }, include: CAMPAIGN_INCLUDE }));
    },

    async usage(campaignId): Promise<CampaignUsage> {
      const items = await tx.$queryRaw<{ garment_type_id: string; color_id: string; size: string; kids: boolean }[]>`
        SELECT i.garment_type_id, i.color_id, i.size, i.kids
        FROM items i JOIN orders o ON o.id = i.order_id JOIN batches b ON b.id = o.batch_id
        WHERE b.campaign_id = ${campaignId}::uuid
        UNION
        SELECT ri.garment_type_id, ri.color_id, ri.size, ri.kids
        FROM order_request_items ri JOIN order_requests r ON r.id = ri.request_id
        WHERE r.campaign_id = ${campaignId}::uuid`;
      const batches = await tx.$queryRaw<{ id: string }[]>`
        SELECT b.id FROM batches b
        WHERE b.campaign_id = ${campaignId}::uuid
          AND (EXISTS (SELECT 1 FROM orders o WHERE o.batch_id = b.id)
            OR EXISTS (SELECT 1 FROM remittances r WHERE r.batch_id = b.id)
            OR EXISTS (SELECT 1 FROM order_requests q WHERE q.batch_id = b.id))`;
      return {
        garmentTypeIds: new Set(items.map((item) => item.garment_type_id)),
        colorIds: new Set(items.map((item) => item.color_id)),
        adultSizes: new Set(items.filter((item) => !item.kids).map((item) => item.size)),
        kidsSizes: new Set(items.filter((item) => item.kids).map((item) => item.size)),
        batchIds: new Set(batches.map((batch) => batch.id)),
      };
    },

    async isSlugTaken(slug, exceptCampaignId) {
      return (await tx.campaign.count({ where: { selfOrderSlug: slug, id: { not: exceptCampaignId } } })) > 0;
    },

    async replace(campaignId, input) {
      await tx.campaign.update({ where: { id: campaignId }, data: scalarFields(input) });
      await replaceCatalog(tx, campaignId, input);
    },

    async setLogo(campaignId, fileName) {
      await tx.campaign.update({ where: { id: campaignId }, data: { logoFileName: fileName } });
    },
  };
}

/** Real id for each row; temporary "new-" ids get a fresh UUID. */
function assignIds(rows: readonly { id: string }[]): Map<string, string> {
  return new Map(rows.map((row) => [row.id, isTemporaryId(row.id) ? randomUUID() : row.id]));
}

/**
 * Types, colors and batches: updates the kept ones, creates the new ones and deletes
 * the removed ones (the use case already refused removing anything in use). Prices
 * and installments are rewritten: items keep the price they were sold for (RN-09).
 */
async function replaceCatalog(tx: PrismaTransaction, campaignId: string, input: CampaignInput): Promise<void> {
  const typeIds = assignIds(input.garmentTypes);
  const colorIds = assignIds(input.colors);
  const batchIds = assignIds(input.batches);
  const idOf = (ids: Map<string, string>, id: string) => ids.get(id) ?? id;

  await tx.garmentType.deleteMany({ where: { campaignId, id: { notIn: [...typeIds.values()] } } });
  await tx.color.deleteMany({ where: { campaignId, id: { notIn: [...colorIds.values()] } } });
  await tx.batch.deleteMany({ where: { campaignId, id: { notIn: [...batchIds.values()] } } });
  // Batch numbers are unique per campaign; moving them aside lets two batches swap numbers.
  await tx.$executeRaw`UPDATE batches SET number = -number - 1 WHERE campaign_id = ${campaignId}::uuid`;

  for (const [position, type] of input.garmentTypes.entries()) {
    const data = { name: type.name, allowsKids: type.allowsKids, active: type.active, position };
    const id = idOf(typeIds, type.id);
    await tx.garmentType.upsert({ where: { id }, update: data, create: { ...data, id, campaignId } });
  }
  for (const [position, color] of input.colors.entries()) {
    const data = { name: color.name, hex: color.hex, active: color.active, position };
    const id = idOf(colorIds, color.id);
    await tx.color.upsert({ where: { id }, update: data, create: { ...data, id, campaignId } });
  }
  for (const [position, batch] of input.batches.entries()) {
    const id = idOf(batchIds, batch.id);
    const data = { number: batch.number, startsOn: toDbDate(batch.startsOn), endsOn: toDbDate(batch.endsOn), position };
    await tx.batch.upsert({ where: { id }, update: data, create: { ...data, id, campaignId } });
    await tx.batchPrice.deleteMany({ where: { batchId: id } });
    await tx.batchPrice.createMany({
      data: batch.prices.map((price) => ({
        batchId: id,
        garmentTypeId: idOf(typeIds, price.garmentTypeId),
        amountCents: price.amountCents,
      })),
    });
    await tx.installment.deleteMany({ where: { batchId: id } });
    await tx.installment.createMany({
      data: batch.installments.map((installment) => ({
        batchId: id,
        number: installment.number,
        dueOn: toDbDate(installment.dueOn),
        amountCents: installment.amountCents,
      })),
    });
  }
}
