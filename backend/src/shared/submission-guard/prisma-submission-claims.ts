import { DomainError } from '../domain/domain-error.js';
import type { PrismaTransaction } from '../prisma/prisma.service.js';
import { IDEMPOTENCY_KEY_WINDOW_SECONDS, type SubmissionClaims, type SubmissionOutcome } from './submission-claims.js';

/** Fingerprints older than the longest window are useless; they are swept on the way. */
const KEEP_FOR_SECONDS = IDEMPOTENCY_KEY_WINDOW_SECONDS;

const idempotencyKeyReused = () =>
  new DomainError('unprocessable', 'IDEMPOTENCY_KEY_REUSED', 'Este envio já foi feito com outros dados. Recarregue a página e tente de novo.');

export function prismaSubmissionClaims(tx: PrismaTransaction): SubmissionClaims {
  return {
    async claim({ fingerprint, windowSeconds, contentHash }) {
      await tx.$executeRaw`DELETE FROM submission_guards WHERE created_at < now() - make_interval(secs => ${KEEP_FOR_SECONDS})`;
      // A concurrent copy blocks on the unique key until the first transaction ends.
      // An expired row is taken over; a recent one is left alone and returns nothing.
      const claimed = await tx.$queryRaw<{ fingerprint: string }[]>`
        INSERT INTO submission_guards (fingerprint, created_at, content_hash)
        VALUES (${fingerprint}, now(), ${contentHash})
        ON CONFLICT (fingerprint) DO UPDATE
          SET created_at = now(), resource_id = NULL, status = NULL, content_hash = EXCLUDED.content_hash
          WHERE submission_guards.created_at < now() - make_interval(secs => ${windowSeconds})
        RETURNING fingerprint`;
      if (claimed.length > 0) return null;
      const earlier = await tx.submissionGuard.findUnique({ where: { fingerprint } });
      // The same key sent with another body or target is a mistake, not a copy.
      if (earlier && earlier.contentHash !== contentHash) throw idempotencyKeyReused();
      if (!earlier?.resourceId || earlier.status === null) {
        throw new DomainError('conflict', 'DUPLICATE_SUBMISSION', 'Este envio já está sendo processado.');
      }
      return { resourceId: earlier.resourceId, status: earlier.status } satisfies SubmissionOutcome;
    },

    async complete({ fingerprint }, outcome) {
      await tx.submissionGuard.update({
        where: { fingerprint },
        data: { resourceId: outcome.resourceId, status: outcome.status },
      });
    },
  };
}
