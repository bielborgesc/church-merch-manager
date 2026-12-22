-- With an Idempotency-Key, the hash of what was sent (body and target), so the same
-- key with other content is refused instead of answered with the first result.
ALTER TABLE "submission_guards" ADD COLUMN "content_hash" TEXT;
