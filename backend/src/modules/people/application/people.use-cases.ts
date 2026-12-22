import { Injectable } from '@nestjs/common';
import { DomainError, notFound, ValidationError } from '../../../shared/domain/domain-error.js';
import { digitsOnly } from '../../../shared/domain/text.js';
import { submissionGuard } from '../../../shared/submission-guard/submission-claims.js';
import type { User } from '../../auth/domain/user.js';
import { findDuplicates, type DuplicateReason } from '../domain/duplicates.js';
import {
  cleanName,
  cleanPhone,
  nameProblem,
  isValidPhone,
  PHONE_MESSAGE,
  searchKey,
  type Person,
} from '../domain/person.js';
import { PeopleRepository } from './ports/people-repository.js';

const MIN_SEARCH_LENGTH = 2;
const MAX_SEARCH_RESULTS = 20;
/** A phone search needs enough digits to mean something. */
const MIN_PHONE_SEARCH_DIGITS = 4;
const HTTP_CREATED = 201;

export interface PersonInput {
  name: string;
  phone: string | null;
  confirmDuplicate: boolean;
}

/** A person the duplicate check found, and why (contract: DuplicateMatch). */
export type DuplicateMatch = Person & { reason: DuplicateReason };

export const personNotFound = () => notFound('Pessoa não encontrada.');

interface PersonFields {
  name: string;
  phone: string | null;
}

/** Name and phone as stored, or the field errors (RN-04). Missing fields stay missing. */
function cleanFields(input: PersonFields): PersonFields;
function cleanFields(input: Partial<PersonFields>): Partial<PersonFields>;
function cleanFields(input: Partial<PersonFields>): Partial<PersonFields> {
  const fields: Record<string, string> = {};
  const name = input.name === undefined ? undefined : cleanName(input.name);
  const phone = input.phone === undefined ? undefined : cleanPhone(input.phone);
  const problem = name === undefined ? null : nameProblem(name);
  if (problem) fields['name'] = problem;
  if (typeof phone === 'string' && !isValidPhone(phone)) fields['phone'] = PHONE_MESSAGE;
  if (Object.keys(fields).length > 0) throw new ValidationError(fields);
  return { name, phone };
}

@Injectable()
export class PeopleUseCases {
  constructor(private readonly people: PeopleRepository) {}

  async search(text: string): Promise<Person[]> {
    const term = text.trim();
    if (term.length < MIN_SEARCH_LENGTH) return [];
    const digits = digitsOnly(term);
    return this.people.search(searchKey(term), digits.length >= MIN_PHONE_SEARCH_DIGITS ? digits : '', MAX_SEARCH_RESULTS);
  }

  /** RN-05: warns about possible duplicates unless the user already confirmed. */
  async create(input: PersonInput, user: User, idempotencyKey: string | null = null): Promise<Person> {
    const { name, phone } = cleanFields(input);

    if (!input.confirmDuplicate) await this.refuseDuplicates(name, phone);

    const guard = submissionGuard(idempotencyKey, 'people:create', user.id, { name, phone });
    const personId = await this.people.transaction(async (tx) => {
      const earlier = await tx.claim(guard);
      if (earlier) return earlier.resourceId;
      const id = await tx.create({ name, searchName: searchKey(name), phone, createdBy: user.id });
      await tx.complete(guard, { resourceId: id, status: HTTP_CREATED });
      return id;
    });
    return this.get(personId);
  }

  async update(id: string, changes: Partial<PersonFields>): Promise<Person> {
    const { name, phone } = cleanFields(changes);
    const existing = await this.people.findById(id);
    if (!existing) throw personNotFound();
    if (phone) {
      const other = await this.people.findOtherWithPhone(phone, id);
      if (other) {
        const [match] = await this.people.findByIds([other.id]);
        throw new DomainError('conflict', 'PHONE_IN_USE', `${other.name} já usa este telefone.`, { match });
      }
    }
    await this.people.update(id, { name, searchName: name === undefined ? undefined : searchKey(name), phone });
    return this.get(id);
  }

  async get(id: string): Promise<Person> {
    const person = await this.people.findById(id);
    if (!person) throw personNotFound();
    return person;
  }

  /** RN-05: people who may be the same person, same phone first (the strong warning, RN-06). */
  async matchesFor(name: string, phone: string | null): Promise<DuplicateMatch[]> {
    const candidates = await this.people.findDuplicateCandidates(searchKey(name), phone);
    const duplicates = findDuplicates(name, phone, candidates);
    if (duplicates.length === 0) return [];
    const reasons = new Map<string, DuplicateReason>(duplicates.map(({ candidate, reason }) => [candidate.id, reason]));
    const people = await this.people.findByIds([...reasons.keys()]);
    return people
      .map((person) => ({ ...person, reason: reasons.get(person.id)! }))
      .sort((a, b) => Number(b.reason === 'same_phone') - Number(a.reason === 'same_phone'));
  }

  private async refuseDuplicates(name: string, phone: string | null): Promise<void> {
    const matches = await this.matchesFor(name, phone);
    if (matches.length === 0) return;
    throw new DomainError('conflict', 'POSSIBLE_DUPLICATE', 'Já existe alguém parecido. Confira antes de cadastrar.', { matches });
  }
}
