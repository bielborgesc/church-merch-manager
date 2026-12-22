import { Prisma } from '../../generated/prisma/client.js';

/** A unique index refused the write (two requests raced for the same row). */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
