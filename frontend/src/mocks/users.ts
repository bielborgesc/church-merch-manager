// Mocked team accounts, following docs/contrato-api.md section 12. Delete with the rest of src/mocks.

import { http, HttpResponse } from 'msw';
import type { ManagedUser, NewUserInput, Role, User, UserChanges } from '../api/types';
import { inactiveUserIds, newId, USERS } from './db';
import { fail, guard, latency } from './handlers';

const API = '/api';
const ROLES: Role[] = ['admin', 'secretary', 'treasurer', 'coordinator', 'viewer'];
const MIN_PASSWORD = 10;

function managed(user: User): ManagedUser {
  return { ...user, active: !inactiveUserIds.has(user.id) };
}

function validate(input: Partial<NewUserInput>, creating: boolean): Record<string, string> {
  const fields: Record<string, string> = {};
  if (input.name !== undefined || creating) {
    const name = input.name?.trim() ?? '';
    if (name.length < 2 || name.length > 80) fields.name = 'Escreva o nome da pessoa.';
  }
  if (creating && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email?.trim() ?? '')) fields.email = 'Confira o e-mail.';
  if ((input.role !== undefined || creating) && !ROLES.includes(input.role as Role)) fields.role = 'Escolha o papel.';
  if ((input.password !== undefined || creating) && (input.password ?? '').length < MIN_PASSWORD) {
    fields.password = `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`;
  }
  return fields;
}

function activeAdmins(): User[] {
  return USERS.filter((user) => user.role === 'admin' && !inactiveUserIds.has(user.id));
}

export const userHandlers = [
  http.get(`${API}/users`, async ({ request }) => {
    const { denied } = guard(request, 'users:manage');
    if (denied) return denied;
    await latency();
    return HttpResponse.json(USERS.map(managed));
  }),

  http.post(`${API}/users`, async ({ request }) => {
    const { denied } = guard(request, 'users:manage');
    if (denied) return denied;
    await latency();
    const body = (await request.json()) as NewUserInput;
    const fields = validate(body, true);
    if (Object.keys(fields).length > 0) return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields });
    const email = body.email.trim().toLowerCase();
    if (USERS.some((user) => user.email === email)) {
      return fail(409, 'EMAIL_IN_USE', 'Já existe um usuário com esse e-mail.', { fields: { email: 'Já existe um usuário com esse e-mail.' } });
    }
    const user: User = { id: newId('u'), name: body.name.trim(), email, role: body.role };
    USERS.push(user);
    return HttpResponse.json(managed(user), { status: 201 });
  }),

  http.patch(`${API}/users/:id`, async ({ request, params }) => {
    const { denied } = guard(request, 'users:manage');
    if (denied) return denied;
    await latency();
    const user = USERS.find((row) => row.id === params.id);
    if (!user) return fail(404, 'NOT_FOUND', 'Usuário não encontrado.');
    const changes = (await request.json()) as UserChanges;
    const fields = validate(changes, false);
    if (Object.keys(fields).length > 0) return fail(400, 'VALIDATION_ERROR', 'Confira os campos destacados.', { fields });

    const losesAdmin = user.role === 'admin' && !inactiveUserIds.has(user.id) && ((changes.role && changes.role !== 'admin') || changes.active === false);
    if (losesAdmin && activeAdmins().length === 1) {
      return fail(422, 'LAST_ADMIN', 'Precisa ficar pelo menos um admin ativo.');
    }
    if (changes.name !== undefined) user.name = changes.name.trim();
    if (changes.role !== undefined) user.role = changes.role;
    if (changes.active === true) inactiveUserIds.delete(user.id);
    if (changes.active === false) inactiveUserIds.add(user.id);
    // A new password is not stored by the mock: any password of 4+ characters signs in.
    return HttpResponse.json(managed(user));
  }),
];
