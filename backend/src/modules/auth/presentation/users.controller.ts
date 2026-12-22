import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { ZodPipe } from '../../../shared/http/zod-body.pipe.js';
import { UuidParam } from '../../../shared/http/uuid-param.pipe.js';
import { collapseSpaces } from '../../../shared/domain/text.js';
import { ManageUsersUseCase } from '../application/manage-users.use-case.js';
import { ROLES } from '../domain/role.js';
import { Requires } from './auth.decorators.js';
import { toManagedUserView } from './user.view.js';

const MAX_USER_NAME_LENGTH = 80;
const name = z.string().transform(collapseSpaces).pipe(z.string().min(2, 'Escreva o nome.').max(MAX_USER_NAME_LENGTH, `Use no máximo ${MAX_USER_NAME_LENGTH} caracteres.`));
const role = z.enum(ROLES, { error: 'Escolha um papel.' });

const createSchema = z.object({
  name,
  email: z.string().trim().toLowerCase().pipe(z.email({ error: 'Digite um e-mail válido.' }).max(254)),
  role,
  password: z.string(),
});

const updateSchema = z.object({
  name: name.optional(),
  role: role.optional(),
  active: z.boolean().optional(),
  password: z.string().optional(),
});

/** Section 10 of the contract. Admin only. */
@Controller('users')
@Requires('users:manage')
export class UsersController {
  constructor(private readonly users: ManageUsersUseCase) {}

  @Get()
  async list() {
    return (await this.users.list()).map(toManagedUserView);
  }

  @Post()
  async create(@Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>) {
    return toManagedUserView(await this.users.create(body));
  }

  @Patch(':id')
  async update(
    @Param('id', new UuidParam('Usuário não encontrado.')) id: string,
    @Body(new ZodPipe(updateSchema)) body: z.infer<typeof updateSchema>,
  ) {
    return toManagedUserView(await this.users.update(id, body));
  }
}
