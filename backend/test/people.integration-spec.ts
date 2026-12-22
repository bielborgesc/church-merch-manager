import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, createTestApp, resetDatabase, TestClock } from './support/test-app.js';
import { createTeam, type TeamUsers } from './support/users.js';

let app: NestExpressApplication;
let team: TeamUsers;

beforeAll(async () => {
  app = await createTestApp(new TestClock('2027-04-10'));
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await resetDatabase(app);
  team = await createTeam(app);
});

function createPerson(name: string, phone: string | null = null, confirmDuplicate = false) {
  return api(app).post('/people', { name, phone, confirmDuplicate }, team.secretary.token);
}

describe('POST /api/people', () => {
  it('cleans the name and keeps only the digits of the phone', async () => {
    const response = await createPerson('  Ana   Beatriz Lima ', '(00) 99900-1234').expect(201);
    expect(response.body).toEqual({ id: expect.any(String), name: 'Ana Beatriz Lima', phone: '00999001234', orders: [] });
  });

  it('validates name and phone', async () => {
    const response = await createPerson('Al', '1234').expect(400);
    expect(response.body.error.fields).toEqual({
      name: 'Escreva o nome completo.',
      phone: 'Telefone precisa ter DDD e 10 ou 11 dígitos.',
    });
  });

  it('drops the country code: +55 and 55 before the area code', async () => {
    expect((await createPerson('Bruno Teixeira', '+55 (00) 99900-2222').expect(201)).body.phone).toBe('00999002222');
    expect((await createPerson('Carla Nogueira', '55 00 9990-0333').expect(201)).body.phone).toBe('0099900333');
  });

  it('refuses a phone without any digit instead of saving no phone', async () => {
    const response = await createPerson('Bruno Teixeira', 'não tenho').expect(400);
    expect(response.body.error.fields).toEqual({ phone: 'Telefone precisa ter DDD e 10 ou 11 dígitos.' });
    await createPerson('Bruno Teixeira', '   ').expect(201);
  });

  it('gives a name over the limit its own message', async () => {
    const response = await createPerson('A'.repeat(81)).expect(400);
    expect(response.body.error.fields).toEqual({ name: 'Use no máximo 80 caracteres.' });
  });

  it('answers 400 with the field for a NUL character, never 500', async () => {
    const response = await createPerson('Ana\u0000 Souza').expect(400);
    expect(response.body.error.fields).toEqual({ name: 'Tem um caractere inválido. Apague e digite de novo.' });
  });

  it('answers 409 POSSIBLE_DUPLICATE for the same phone, strongest first', async () => {
    const ana = (await createPerson('Ana Beatriz Lima', '00999001234').expect(201)).body;

    const response = await createPerson('Outra Pessoa', '(00) 99900-1234').expect(409);

    expect(response.body.error).toEqual({
      code: 'POSSIBLE_DUPLICATE',
      message: 'Já existe alguém parecido. Confira antes de cadastrar.',
      details: { matches: [{ ...ana, reason: 'same_phone' }] },
    });
  });

  it('warns about a similar name without accents and creates it when confirmed', async () => {
    await createPerson('Ana Beatriz Lima').expect(201);

    const warning = await createPerson('ana lima').expect(409);
    expect(warning.body.error.details.matches[0].reason).toBe('similar_name');

    await createPerson('ana lima', null, true).expect(201);
  });

  it('creates once when the same confirmed submission arrives twice at the same time', async () => {
    const [first, second] = await Promise.all([
      createPerson('Bruno Carvalho', null, true),
      createPerson('Bruno Carvalho', null, true),
    ]);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
  });

  it('creates two people with the same data when the keys differ', async () => {
    const send = (key: string) =>
      api(app).post('/people', { name: 'Davi Prado', phone: null, confirmDuplicate: true }, team.secretary.token).set('Idempotency-Key', key);
    const first = await send('3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f').expect(201);
    const again = await send('3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f').expect(201);
    const other = await send('4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f80').expect(201);

    expect(again.body.id).toBe(first.body.id);
    expect(other.body.id).not.toBe(first.body.id);
  });

  it('is only for admin and secretary', async () => {
    for (const role of ['treasurer', 'coordinator', 'viewer'] as const) {
      await api(app).post('/people', { name: 'Ana Beatriz Lima' }, team[role].token).expect(403);
    }
    await api(app).post('/people', { name: 'Ana Beatriz Lima' }, team.admin.token).expect(201);
  });
});

describe('GET /api/people', () => {
  beforeEach(async () => {
    await createPerson('João Conceição', '00911112222', true).expect(201);
    await createPerson('Joana Prado', null, true).expect(201);
    await createPerson('Mateus Carvalho', '00933334444', true).expect(201);
  });

  it('finds people without accents, partially and with a typo', async () => {
    const byAccent = await api(app).get('/people?search=joao', team.viewer.token).expect(200);
    // The best match comes first; close names may follow.
    expect(byAccent.body[0].name).toBe('João Conceição');

    const partial = await api(app).get('/people?search=jo', team.viewer.token).expect(200);
    expect(partial.body).toHaveLength(2);

    const typo = await api(app).get('/people?search=matheus', team.viewer.token).expect(200);
    expect(typo.body.map((person: { name: string }) => person.name)).toContain('Mateus Carvalho');
  });

  it('finds people by phone digits', async () => {
    const response = await api(app).get('/people?search=3333-4', team.viewer.token).expect(200);
    expect(response.body.map((person: { name: string }) => person.name)).toEqual(['Mateus Carvalho']);
  });

  it('returns nothing for less than 2 characters and treats wildcards as text', async () => {
    await api(app).get('/people?search=j', team.viewer.token).expect(200, []);
    await api(app).get('/people?search=%25%25', team.viewer.token).expect(200, []);
  });
});

describe('PATCH /api/people/:id', () => {
  it('edits the name and phone', async () => {
    const ana = (await createPerson('Ana Beatriz Lima').expect(201)).body;

    const response = await api(app).patch(`/people/${ana.id}`, { name: 'Ana Beatriz Lima Souza', phone: '00 98888-7777' }, team.admin.token).expect(200);

    expect(response.body).toMatchObject({ name: 'Ana Beatriz Lima Souza', phone: '00988887777' });
  });

  it('answers 409 PHONE_IN_USE when another person has the phone', async () => {
    const ana = (await createPerson('Ana Beatriz Lima', '00999001234').expect(201)).body;
    const bruno = (await createPerson('Bruno Souza').expect(201)).body;

    const response = await api(app).patch(`/people/${bruno.id}`, { phone: '00999001234' }, team.secretary.token).expect(409);

    expect(response.body.error.code).toBe('PHONE_IN_USE');
    expect(response.body.error.details.match.id).toBe(ana.id);
  });

  it('answers 404 for an unknown person and 403 for the treasurer', async () => {
    await api(app).patch('/people/00000000-0000-4000-8000-000000000000', { name: 'Ana Lima' }, team.admin.token).expect(404);
    await api(app).patch('/people/not-a-uuid', { name: 'Ana Lima' }, team.admin.token).expect(404);
    const ana = (await createPerson('Ana Beatriz Lima').expect(201)).body;
    await api(app).patch(`/people/${ana.id}`, { name: 'Ana Lima' }, team.treasurer.token).expect(403);
  });
});
