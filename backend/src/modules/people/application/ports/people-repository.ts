import type { SubmissionClaims } from '../../../../shared/submission-guard/submission-claims.js';
import type { DuplicateCandidate } from '../../domain/duplicates.js';
import type { Person } from '../../domain/person.js';

export interface NewPerson {
  name: string;
  searchName: string;
  phone: string | null;
  createdBy: string;
}

export interface PeopleTransaction extends SubmissionClaims {
  create(person: NewPerson): Promise<string>;
}

export abstract class PeopleRepository {
  abstract findById(id: string): Promise<Person | null>;

  abstract findByIds(ids: readonly string[]): Promise<Person[]>;

  /** Up to `limit` people by name (accent-free, partial, typo-tolerant) or phone digits. */
  abstract search(searchName: string, phoneDigits: string, limit: number): Promise<Person[]>;

  /** People who might be the same person: same phone or a name that looks alike. */
  abstract findDuplicateCandidates(searchName: string, phone: string | null): Promise<DuplicateCandidate[]>;

  /** Another person with this phone, if any. */
  abstract findOtherWithPhone(phone: string, exceptId: string): Promise<DuplicateCandidate | null>;

  abstract update(id: string, changes: { name?: string; searchName?: string; phone?: string | null }): Promise<void>;

  abstract transaction<T>(work: (tx: PeopleTransaction) => Promise<T>): Promise<T>;
}
