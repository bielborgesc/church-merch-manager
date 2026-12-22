import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { UuidParam } from '../../../shared/http/uuid-param.pipe.js';
import { IdempotencyKey } from '../../../shared/http/idempotency-key.js';
import { ZodPipe } from '../../../shared/http/zod-body.pipe.js';
import type { User } from '../../auth/domain/user.js';
import { CurrentUser, Requires } from '../../auth/presentation/auth.decorators.js';
import { PeopleUseCases } from '../application/people.use-cases.js';
import type { Person } from '../domain/person.js';
import { MAX_NAME_LENGTH } from '../domain/person.js';

const name = z.string({ error: 'Escreva o nome completo.' }).max(200, `Use no máximo ${MAX_NAME_LENGTH} caracteres.`);
const phone = z.string().max(40, 'Telefone precisa ter DDD e 10 ou 11 dígitos.').nullable();

const createSchema = z.object({ name, phone: phone.optional().default(null), confirmDuplicate: z.boolean().optional().default(false) });
const updateSchema = z.object({ name: name.optional(), phone: phone.optional() });
const searchSchema = z.object({ search: z.string().max(100).optional().default('') });

@Controller('people')
export class PeopleController {
  constructor(private readonly people: PeopleUseCases) {}

  @Get()
  search(@Query(new ZodPipe(searchSchema)) query: z.infer<typeof searchSchema>): Promise<Person[]> {
    return this.people.search(query.search);
  }

  @Post()
  @Requires('people:edit')
  create(
    @Body(new ZodPipe(createSchema)) body: z.infer<typeof createSchema>,
    @CurrentUser() user: User,
    @IdempotencyKey() idempotencyKey: string | null,
  ): Promise<Person> {
    return this.people.create(body, user, idempotencyKey);
  }

  @Patch(':id')
  @Requires('people:edit')
  update(
    @Param('id', new UuidParam('Pessoa não encontrada.')) id: string,
    @Body(new ZodPipe(updateSchema)) body: z.infer<typeof updateSchema>,
  ): Promise<Person> {
    return this.people.update(id, body);
  }
}
