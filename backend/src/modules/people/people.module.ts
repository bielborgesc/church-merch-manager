import { Module } from '@nestjs/common';
import { PeopleUseCases } from './application/people.use-cases.js';
import { PeopleRepository } from './application/ports/people-repository.js';
import { PrismaPeopleRepository } from './infrastructure/prisma-people.repository.js';
import { PeopleController } from './presentation/people.controller.js';

@Module({
  controllers: [PeopleController],
  providers: [PeopleUseCases, { provide: PeopleRepository, useClass: PrismaPeopleRepository }],
  exports: [PeopleUseCases],
})
export class PeopleModule {}
