-- CreateEnum
CREATE TYPE "order_request_status" AS ENUM ('pending', 'confirmed', 'declined');

-- AlterTable
-- Existing campaigns get a neutral slug and the default reply; the admin edits both.
ALTER TABLE "campaigns" ADD COLUMN     "confirmation_message_template" TEXT NOT NULL DEFAULT 'Olá, {nome}! Seu pedido {codigo} ({evento}) está confirmado.' || chr(10) || chr(10) || 'Total: {valor}.' || chr(10) || chr(10) || 'Pix: {chave} ({titular}).' || chr(10) || chr(10) || 'Depois de pagar, mande o comprovante aqui. Obrigado!',
ADD COLUMN     "self_order_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "self_order_phone" TEXT,
ADD COLUMN     "self_order_slug" TEXT NOT NULL DEFAULT 'campanha-' || substr(md5(random()::text), 1, 10);
ALTER TABLE "campaigns" ALTER COLUMN "confirmation_message_template" DROP DEFAULT, ALTER COLUMN "self_order_slug" DROP DEFAULT;

-- CreateTable
CREATE TABLE "order_requests" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "order_request_status" NOT NULL DEFAULT 'pending',
    "decided_at" TIMESTAMPTZ(3),
    "decided_by" UUID,
    "order_id" UUID,
    "decline_reason" TEXT,

    CONSTRAINT "order_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_request_items" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "garment_type_id" UUID NOT NULL,
    "color_id" UUID NOT NULL,
    "size" TEXT NOT NULL,
    "kids" BOOLEAN NOT NULL,
    "for_whom" TEXT,
    "amount_cents" INTEGER NOT NULL,

    CONSTRAINT "order_request_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit_hits" (
    "bucket" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "window_start" TIMESTAMPTZ(3) NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "rate_limit_hits_pkey" PRIMARY KEY ("bucket","key_hash","window_start")
);

-- CreateIndex
CREATE INDEX "order_requests_campaign_id_status_created_at_idx" ON "order_requests"("campaign_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "order_requests_campaign_id_code_key" ON "order_requests"("campaign_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "order_request_items_request_id_position_key" ON "order_request_items"("request_id", "position");

-- CreateIndex
CREATE INDEX "rate_limit_hits_window_start_idx" ON "rate_limit_hits"("window_start");

-- CreateIndex
CREATE UNIQUE INDEX "campaigns_self_order_slug_key" ON "campaigns"("self_order_slug");

-- AddForeignKey
ALTER TABLE "order_requests" ADD CONSTRAINT "order_requests_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_requests" ADD CONSTRAINT "order_requests_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_requests" ADD CONSTRAINT "order_requests_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_request_items" ADD CONSTRAINT "order_request_items_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "order_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_request_items" ADD CONSTRAINT "order_request_items_garment_type_id_fkey" FOREIGN KEY ("garment_type_id") REFERENCES "garment_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_request_items" ADD CONSTRAINT "order_request_items_color_id_fkey" FOREIGN KEY ("color_id") REFERENCES "colors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Rules the database keeps even if the code has a bug.
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_self_order_slug_format" CHECK ("self_order_slug" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$');
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_self_order_phone_digits" CHECK ("self_order_phone" IS NULL OR "self_order_phone" ~ '^[0-9]{10,11}$');
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_self_order_needs_phone" CHECK (NOT "self_order_enabled" OR "self_order_phone" IS NOT NULL);
ALTER TABLE "order_requests" ADD CONSTRAINT "order_requests_code_format" CHECK ("code" ~ '^[ACDEFGHJKMNPQRTUVWXY34679]{6}$');
ALTER TABLE "order_requests" ADD CONSTRAINT "order_requests_phone_digits" CHECK ("phone" ~ '^[0-9]{10,11}$');
ALTER TABLE "order_requests" ADD CONSTRAINT "order_requests_decision" CHECK (
  ("status" = 'pending' AND "decided_at" IS NULL AND "decided_by" IS NULL AND "order_id" IS NULL)
  OR ("status" = 'confirmed' AND "decided_at" IS NOT NULL AND "decided_by" IS NOT NULL AND "order_id" IS NOT NULL)
  OR ("status" = 'declined' AND "decided_at" IS NOT NULL AND "decided_by" IS NOT NULL AND "order_id" IS NULL));
ALTER TABLE "order_request_items" ADD CONSTRAINT "order_request_items_amount_positive" CHECK ("amount_cents" > 0);
ALTER TABLE "rate_limit_hits" ADD CONSTRAINT "rate_limit_hits_count_positive" CHECK ("count" > 0);
