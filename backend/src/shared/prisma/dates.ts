import type { IsoDate } from '../domain/calendar.js';

// PostgreSQL keeps business days as DATE; Prisma hands them over as a Date at
// midnight UTC. These convert without any time zone in between.

export function toDbDate(date: IsoDate): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export function fromDbDate(value: Date): IsoDate {
  return value.toISOString().slice(0, 10);
}
