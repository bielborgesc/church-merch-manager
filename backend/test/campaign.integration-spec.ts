import type { NestExpressApplication } from '@nestjs/platform-express';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EnsureCampaignUseCase } from '../src/modules/campaign/application/ensure-campaign.use-case.js';
import { PrismaService } from '../src/shared/prisma/prisma.service.js';
import { campaignBody, catalogOf, setUpCampaign, type CampaignView } from './support/campaign.js';
import { api, createTestApp, MERCHLY_HEADER, resetDatabase, TestClock } from './support/test-app.js';
import { createTeam, type TeamUsers } from './support/users.js';

let app: NestExpressApplication;
let team: TeamUsers;
const clock = new TestClock('2027-04-10');

beforeAll(async () => {
  app = await createTestApp(clock);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  clock.set('2027-04-10');
  await resetDatabase(app);
  team = await createTeam(app);
});

function withIds(campaign: CampaignView, overrides: Record<string, unknown> = {}) {
  return { ...campaign, ...overrides };
}

describe('GET /api/campaigns/current', () => {
  it('answers 404 NO_ACTIVE_CAMPAIGN before the first campaign exists', async () => {
    const response = await api(app).get('/campaigns/current', team.viewer.token).expect(404);
    expect(response.body.error.code).toBe('NO_ACTIVE_CAMPAIGN');
  });

  it('returns the campaign to every role, with the current batch', async () => {
    const saved = await setUpCampaign(app, team.admin.token);

    const response = await api(app).get('/campaigns/current', team.viewer.token).expect(200);

    expect(response.body).toEqual(saved);
    expect(response.body.currentBatchId).toBe(saved.batches[0]!.id);
    expect(response.body.pix).toEqual({ keyType: 'email', key: 'pix@exemplo.org', holder: 'Tesouraria Exemplo', bank: null });
    expect(response.body.branding.logoUrl).toBeNull();
  });

  it('has no current batch between periods', async () => {
    await setUpCampaign(app, team.admin.token);
    clock.set('2027-07-01');
    const response = await api(app).get('/campaigns/current', team.viewer.token).expect(200);
    expect(response.body.currentBatchId).toBeNull();
  });
});

describe('PUT /api/campaigns/current', () => {
  it('turns temporary ids into real ones, references included', async () => {
    const saved = await setUpCampaign(app, team.admin.token);
    const { normal, dress } = catalogOf(saved);

    expect(normal).toMatch(/^[0-9a-f-]{36}$/);
    expect(saved.batches[0]!.prices).toEqual([
      { garmentTypeId: normal, amountCents: 4500 },
      { garmentTypeId: dress, amountCents: 7500 },
    ]);
    expect(saved.colors[0]!.hex).toBe('#C8B48E');
    expect(saved.batches[0]!.installments).toEqual([
      { number: 1, dueOn: '2027-05-10', amountCents: null },
      { number: 2, dueOn: '2027-06-10', amountCents: null },
    ]);
  });

  it('keeps a fixed amount per installment when given', async () => {
    const saved = await setUpCampaign(app, team.admin.token);
    const batches = saved.batches.map((batch, index) =>
      index === 0 ? { ...batch, installments: [{ number: 1, dueOn: '2027-05-10', amountCents: 100000 }, batch.installments[1]] } : batch,
    );

    const response = await api(app).put('/campaigns/current', withIds(saved, { batches }), team.admin.token).expect(200);

    expect(response.body.batches[0].installments[0]).toEqual({ number: 1, dueOn: '2027-05-10', amountCents: 100000 });
  });

  it('is only for the admin', async () => {
    await app.get(EnsureCampaignUseCase).execute();
    for (const role of ['secretary', 'treasurer', 'coordinator', 'viewer'] as const) {
      await api(app).put('/campaigns/current', campaignBody(), team[role].token).expect(403);
    }
  });

  it('reports invalid fields with dotted names', async () => {
    await app.get(EnsureCampaignUseCase).execute();
    const body = campaignBody({
      name: ' ',
      pix: { keyType: 'cpf', key: '123.456.789-00', holder: 'Tesouraria', bank: null },
      chargeMessageTemplate: 'Sem valor',
    });

    const response = await api(app).put('/campaigns/current', body, team.admin.token).expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.fields).toMatchObject({ name: expect.any(String) });
  });

  it('reports a Pix key that does not match its type and a missing {valor}', async () => {
    await app.get(EnsureCampaignUseCase).execute();
    const body = campaignBody({
      pix: { keyType: 'cpf', key: '123.456.789-00', holder: 'Tesouraria', bank: null },
      chargeMessageTemplate: 'Sem valor',
    });

    const response = await api(app).put('/campaigns/current', body, team.admin.token).expect(400);

    expect(response.body.error.fields).toEqual({
      'pix.key': 'CPF inválido. Confira os 11 números.',
      chargeMessageTemplate: 'A mensagem precisa ter {valor}.',
    });
  });

  it('answers 422 BATCH_OVERLAP for overlapping periods', async () => {
    await app.get(EnsureCampaignUseCase).execute();
    const body = campaignBody();
    body.batches[1]!.startsOn = '2027-04-30';

    const response = await api(app).put('/campaigns/current', body, team.admin.token).expect(422);

    expect(response.body.error.code).toBe('BATCH_OVERLAP');
  });

  it('answers 409 IN_USE when removing a type, color, size or batch that has items', async () => {
    const saved = await setUpCampaign(app, team.admin.token);
    const { normal, sand } = catalogOf(saved);
    const person = await api(app).post('/people', { name: 'Ana Beatriz Lima', phone: null }, team.secretary.token).expect(201);
    await api(app)
      .post(
        '/orders',
        { personId: person.body.id, items: [{ garmentTypeId: normal, colorId: sand, size: 'M', kids: false, forWhom: null }] },
        team.secretary.token,
      )
      .expect(201);

    const response = await api(app)
      .put(
        '/campaigns/current',
        withIds(saved, {
          garmentTypes: saved.garmentTypes.slice(1),
          colors: saved.colors.slice(1),
          adultSizes: ['P', 'G'],
          batches: saved.batches.slice(1).map((batch) => ({ ...batch, prices: batch.prices.slice(1) })),
        }),
        team.admin.token,
      )
      .expect(409);

    expect(response.body.error.code).toBe('IN_USE');
    expect(response.body.error.details.items).toEqual(expect.arrayContaining([normal, sand, saved.batches[0]!.id, 'M']));
    expect(response.body.error.message).toMatch(/Desative em vez de remover\. Lote 1 já tem pedidos ou repasses e não pode ser removido\.$/);

    const onlyBatch = await api(app)
      .put('/campaigns/current', withIds(saved, { batches: saved.batches.slice(1) }), team.admin.token)
      .expect(409);
    expect(onlyBatch.body.error.message).toBe('Lote 1 já tem pedidos ou repasses e não pode ser removido.');
  });

  it('says what the price ceiling is', async () => {
    const saved = await setUpCampaign(app, team.admin.token);
    const batches = saved.batches.map((batch) => ({ ...batch, prices: batch.prices.map((price) => ({ ...price, amountCents: 10_000_001 })) }));

    const response = await api(app).put('/campaigns/current', withIds(saved, { batches }), team.admin.token).expect(400);

    expect(Object.values(response.body.error.fields)).toContain('Valor alto demais: até R$ 100.000,00.');
  });

  it('allows deactivating what is in use and removing what is not', async () => {
    const saved = await setUpCampaign(app, team.admin.token);
    const garmentTypes = saved.garmentTypes.map((type) => ({ ...type, active: false }));

    const response = await api(app)
      .put('/campaigns/current', withIds(saved, { garmentTypes, colors: saved.colors.slice(0, 1) }), team.admin.token)
      .expect(200);

    expect(response.body.garmentTypes.every((type: { active: boolean }) => !type.active)).toBe(true);
    expect(response.body.colors).toHaveLength(1);
  });

  it('saves the public page settings, with the WhatsApp in digits', async () => {
    const saved = await setUpCampaign(app, team.admin.token);
    const body = withIds(saved, { selfOrder: { enabled: true, slug: 'camisetas-2027', whatsAppPhone: '(00) 99000-4321' } });

    const response = await api(app).put('/campaigns/current', body, team.admin.token).expect(200);

    expect(response.body.selfOrder).toEqual({ enabled: true, slug: 'camisetas-2027', whatsAppPhone: '00990004321' });
    expect(response.body.confirmationMessageTemplate).toBe('Olá, {nome}! Pedido {codigo} confirmado: {valor}.');
  });

  it('validates slug, WhatsApp and confirmation message', async () => {
    const saved = await setUpCampaign(app, team.admin.token);
    const body = withIds(saved, {
      selfOrder: { enabled: true, slug: 'Com Espaço', whatsAppPhone: null },
      confirmationMessageTemplate: 'Confirmado!',
    });

    const response = await api(app).put('/campaigns/current', body, team.admin.token).expect(400);

    expect(Object.keys(response.body.error.fields).sort()).toEqual([
      'confirmationMessageTemplate',
      'selfOrder.slug',
      'selfOrder.whatsAppPhone',
    ]);
  });

  it('answers 409 SLUG_IN_USE when another campaign has the slug', async () => {
    const saved = await setUpCampaign(app, team.admin.token);
    await app.get(PrismaService).campaign.create({
      data: {
        name: 'Camisetas 2026',
        year: 2026,
        active: false,
        organizationName: 'Juventude Exemplo',
        pdfTitle: 'Pedido',
        chargeMessageTemplate: '{valor}',
        confirmationMessageTemplate: '{valor}',
        selfOrderSlug: 'camisetas-2026',
      },
    });
    const body = withIds(saved, { selfOrder: { ...(saved['selfOrder'] as object), slug: 'camisetas-2026' } });

    const response = await api(app).put('/campaigns/current', body, team.admin.token).expect(409);

    expect(response.body.error.code).toBe('SLUG_IN_USE');
  });

  it('refuses ids from nowhere', async () => {
    const saved = await setUpCampaign(app, team.admin.token);
    const colors = [{ ...saved.colors[0]!, id: '00000000-0000-4000-8000-000000000000' }];

    await api(app).put('/campaigns/current', withIds(saved, { colors }), team.admin.token).expect(400);
  });
});

describe('logo', () => {
  async function png(width: number, height: number): Promise<Buffer> {
    return sharp({ create: { width, height, channels: 3, background: '#3F7FB5' } })
      .withExif({ IFD0: { Copyright: 'Exemplo' } })
      .png()
      .toBuffer();
  }

  function upload(file: Buffer, name: string, token: string) {
    return api(app)
      .raw()
      .put('/api/campaigns/current/logo')
      .set(MERCHLY_HEADER)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', file, { filename: name, contentType: 'image/png' });
  }

  it('re-encodes the image as WebP up to 512 px and serves it with safe headers', async () => {
    await setUpCampaign(app, team.admin.token);

    const response = await upload(await png(1200, 600), 'logo.png', team.admin.token).expect(200);

    const logoUrl: string = response.body.branding.logoUrl;
    expect(logoUrl).toMatch(/^\/api\/files\/logos\/[0-9a-f-]{36}\.webp$/);
    const file = await api(app).raw().get(logoUrl).buffer(true).expect(200);
    expect(file.headers['content-type']).toBe('image/webp');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    const metadata = await sharp(file.body as Buffer).metadata();
    expect(metadata).toMatchObject({ format: 'webp', width: 512, height: 256 });
    expect(metadata.exif).toBeUndefined();
  });

  it('deletes the previous file when the logo changes or is removed', async () => {
    await setUpCampaign(app, team.admin.token);
    const first = (await upload(await png(64, 64), 'a.png', team.admin.token).expect(200)).body.branding.logoUrl as string;
    const second = (await upload(await png(64, 64), 'b.png', team.admin.token).expect(200)).body.branding.logoUrl as string;

    expect(second).not.toBe(first);
    await api(app).raw().get(first).expect(404);

    const removed = await api(app).delete('/campaigns/current/logo', team.admin.token).expect(200);
    expect(removed.body.branding.logoUrl).toBeNull();
    await api(app).raw().get(second).expect(404);
    await api(app).delete('/campaigns/current/logo', team.admin.token).expect(200);
  });

  it('refuses SVG whatever the name or the Content-Type say', async () => {
    await setUpCampaign(app, team.admin.token);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

    const response = await upload(svg, 'logo.png', team.admin.token).expect(400);

    expect(response.body.error.fields.file).toBe('Use uma imagem PNG, JPG ou WebP.');
  });

  it('refuses a broken image, a missing file and a file over 1 MB', async () => {
    await setUpCampaign(app, team.admin.token);
    const broken = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);
    await upload(broken, 'x.png', team.admin.token).expect(400);

    await api(app).put('/campaigns/current/logo', undefined, team.admin.token).expect(400);

    const tooLarge = await upload(Buffer.alloc(1024 * 1024 + 1), 'big.png', team.admin.token).expect(413);
    expect(tooLarge.body).toEqual({ error: { code: 'FILE_TOO_LARGE', message: 'A imagem pode ter até 1 MB.' } });
  });

  it('is only for the admin', async () => {
    await setUpCampaign(app, team.admin.token);
    await upload(await png(10, 10), 'a.png', team.secretary.token).expect(403);
    await api(app).delete('/campaigns/current/logo', team.treasurer.token).expect(403);
  });

  it('serves only <uuid>.webp names', async () => {
    await api(app).raw().get('/api/files/logos/..%2F..%2Fetc%2Fpasswd').expect(404);
    await api(app).raw().get('/api/files/logos/0b6e2f4c-1d7a-4c11-9a51-6f0f3c2b8e10.webp').expect(404);
  });
});
