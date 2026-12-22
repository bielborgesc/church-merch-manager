import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { prismaSubmissionClaims } from '../../../shared/submission-guard/prisma-submission-claims.js';
import { PeopleRepository, type PeopleTransaction } from '../application/ports/people-repository.js';
import type { DuplicateCandidate } from '../domain/duplicates.js';
import type { Person } from '../domain/person.js';

/** pg_trgm word similarity from which a typed name counts as a match. */
const SEARCH_SIMILARITY = 0.45;
/** Looser: the domain decides what is really a duplicate. */
const DUPLICATE_SIMILARITY = 0.3;
const MAX_DUPLICATE_CANDIDATES = 50;

/** Escapes the LIKE wildcards a user may type. */
function likeLiteral(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}

@Injectable()
export class PrismaPeopleRepository extends PeopleRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(id: string): Promise<Person | null> {
    const [person] = await this.findByIds([id]);
    return person ?? null;
  }

  async findByIds(ids: readonly string[]): Promise<Person[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.person.findMany({
      where: { id: { in: [...ids] } },
      select: {
        id: true,
        name: true,
        phone: true,
        orders: {
          where: { batch: { campaign: { active: true } } },
          select: { id: true, batchId: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [row] : [];
    });
  }

  async search(searchName: string, phoneDigits: string, limit: number): Promise<Person[]> {
    const contains = `%${likeLiteral(searchName)}%`;
    const startsWith = `${likeLiteral(searchName)}%`;
    const phoneContains = phoneDigits ? `%${phoneDigits}%` : null;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM people
      WHERE search_name LIKE ${contains}
         OR word_similarity(${searchName}, search_name) >= ${SEARCH_SIMILARITY}
         OR (${phoneContains}::text IS NOT NULL AND phone LIKE ${phoneContains})
      ORDER BY (search_name LIKE ${startsWith}) DESC,
               word_similarity(${searchName}, search_name) DESC,
               search_name
      LIMIT ${limit}`;
    return this.findByIds(rows.map((row) => row.id));
  }

  findDuplicateCandidates(searchName: string, phone: string | null): Promise<DuplicateCandidate[]> {
    const firstWord = searchName.split(' ')[0] ?? searchName;
    return this.prisma.$queryRaw<DuplicateCandidate[]>`
      SELECT id, name, phone FROM people
      WHERE (${phone}::text IS NOT NULL AND phone = ${phone})
         OR similarity(search_name, ${searchName}) >= ${DUPLICATE_SIMILARITY}
         OR split_part(search_name, ' ', 1) = ${firstWord}
      ORDER BY similarity(search_name, ${searchName}) DESC
      LIMIT ${MAX_DUPLICATE_CANDIDATES}`;
  }

  findOtherWithPhone(phone: string, exceptId: string): Promise<DuplicateCandidate | null> {
    return this.prisma.person.findFirst({
      where: { phone, id: { not: exceptId } },
      select: { id: true, name: true, phone: true },
    });
  }

  async update(id: string, changes: { name?: string; searchName?: string; phone?: string | null }): Promise<void> {
    await this.prisma.person.update({ where: { id }, data: changes });
  }

  transaction<T>(work: (tx: PeopleTransaction) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) =>
      work({
        ...prismaSubmissionClaims(tx),
        async create(person) {
          return (await tx.person.create({ data: person, select: { id: true } })).id;
        },
      }),
    );
  }
}
