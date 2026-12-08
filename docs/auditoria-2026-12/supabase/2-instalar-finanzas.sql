-- PASO 2 — INSTALAR EL MÓDULO DE FINANZAS (migración 20261203000000_finance)
-- Pegar todo en Supabase → SQL Editor → Run. Corre como UNA sola transacción:
-- si algo falla, no queda nada a medias (la base vuelve a como estaba).
-- Solo AGREGA 17 tablas nuevas (Fin…). No modifica ni borra tablas ni datos existentes.
-- Si ya estaba instalada, se detiene con un mensaje y no hace nada.

BEGIN;
SET LOCAL search_path TO "public";

DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261203000000_finance') OR to_regclass('"FinConcept"') IS NOT NULL THEN
    RAISE EXCEPTION 'La migracion 20261203000000_finance ya esta aplicada. No se hizo nada.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261202000000_barrel_library' AND finished_at IS NOT NULL AND rolled_back_at IS NULL) THEN
    RAISE EXCEPTION 'Falta la migracion anterior 20261202000000_barrel_library. No se hizo nada.';
  END IF;
END
$guard$;

-- ======== Contenido exacto de prisma/migrations/20261203000000_finance/migration.sql ========
-- Finanzas y cobranzas: catalog, price history, templates, charges/obligations, payments,
-- allocations, payment requests. Additive only: no existing table or row is changed.

-- CreateTable
CREATE TABLE "FinConcept" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "attachTo" TEXT NOT NULL DEFAULT 'barrel',
    "billingFrequency" TEXT NOT NULL,
    "billingTrigger" TEXT NOT NULL DEFAULT 'manual',
    "quantitySource" TEXT NOT NULL DEFAULT 'fixed',
    "defaultQuantity" DECIMAL(14,3),
    "barrelType" TEXT,
    "productionType" TEXT,
    "customerVisible" BOOLEAN NOT NULL DEFAULT true,
    "internalNotes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinConcept_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinPrice" (
    "id" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "unitPriceMinor" BIGINT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinPriceAgreement" (
    "id" TEXT NOT NULL,
    "conceptId" TEXT,
    "scope" TEXT NOT NULL,
    "ownerId" TEXT,
    "barrelId" TEXT,
    "productionId" TEXT,
    "currency" TEXT,
    "unitPriceMinor" BIGINT,
    "discountBp" INTEGER,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "endedById" TEXT,

    CONSTRAINT "FinPriceAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinResponsibility" (
    "id" TEXT NOT NULL,
    "barrelId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "percent" DECIMAL(7,4) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinResponsibility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "appliesTo" TEXT NOT NULL DEFAULT 'barrel',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinTemplateItem" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "conceptId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "quantity" DECIMAL(14,3),
    "included" BOOLEAN NOT NULL DEFAULT true,
    "installments" INTEGER NOT NULL DEFAULT 1,
    "installmentPercents" TEXT,
    "installmentIntervalMonths" INTEGER NOT NULL DEFAULT 1,
    "dueOffsetDays" INTEGER,
    "estimated" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,

    CONSTRAINT "FinTemplateItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinOperation" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "summary" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinCharge" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'charge',
    "status" TEXT NOT NULL DEFAULT 'active',
    "conceptId" TEXT,
    "conceptKey" TEXT,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "barrelId" TEXT,
    "productionId" TEXT,
    "periodLabel" TEXT,
    "periodStart" DATE,
    "periodEnd" DATE,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitPriceMinor" BIGINT NOT NULL,
    "originalMinor" BIGINT NOT NULL,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "totalMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "priceSource" TEXT NOT NULL,
    "priceId" TEXT,
    "priceVersion" INTEGER,
    "agreementId" TEXT,
    "catalogUnitPriceMinor" BIGINT,
    "issueDate" DATE NOT NULL,
    "dedupeKey" TEXT,
    "operationId" TEXT,
    "templateId" TEXT,
    "adminNotes" TEXT,
    "customerNotes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancelReason" TEXT,

    CONSTRAINT "FinCharge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinObligation" (
    "id" TEXT NOT NULL,
    "chargeId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'confirmed',
    "currency" TEXT NOT NULL,
    "originalMinor" BIGINT NOT NULL,
    "discountMinor" BIGINT NOT NULL DEFAULT 0,
    "amountMinor" BIGINT NOT NULL,
    "sharePercent" DECIMAL(7,4),
    "installmentNo" INTEGER NOT NULL DEFAULT 1,
    "installmentCount" INTEGER NOT NULL DEFAULT 1,
    "dueDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancelReason" TEXT,

    CONSTRAINT "FinObligation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinAdjustment" (
    "id" TEXT NOT NULL,
    "obligationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinPaymentMethod" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinPaymentMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinPayment" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'payment',
    "status" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "methodId" TEXT,
    "methodLabel" TEXT,
    "reference" TEXT,
    "notes" TEXT,
    "customerNote" TEXT,
    "proofUrl" TEXT,
    "barrelId" TEXT,
    "idempotencyKey" TEXT,
    "registeredById" TEXT,
    "registeredByName" TEXT,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "rejectedById" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "infoRequested" TEXT,
    "reversedById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinAllocation" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "obligationId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "paymentAmountMinor" BIGINT NOT NULL,
    "fxRate" DECIMAL(20,8),
    "fxDate" DATE,
    "fxSource" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversedAt" TIMESTAMP(3),
    "reversedById" TEXT,

    CONSTRAINT "FinAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinPaymentRequest" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "barrelId" TEXT,
    "currency" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "deadline" DATE,
    "instructions" TEXT,
    "message" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "issuedAt" TIMESTAMP(3),
    "shareChannel" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,

    CONSTRAINT "FinPaymentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinPaymentRequestItem" (
    "requestId" TEXT NOT NULL,
    "obligationId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,

    CONSTRAINT "FinPaymentRequestItem_pkey" PRIMARY KEY ("requestId","obligationId")
);

-- CreateTable
CREATE TABLE "FinNote" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinConcept_key_key" ON "FinConcept"("key");

-- CreateIndex
CREATE INDEX "FinPrice_conceptId_effectiveFrom_idx" ON "FinPrice"("conceptId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "FinPrice_conceptId_version_key" ON "FinPrice"("conceptId", "version");

-- CreateIndex
CREATE INDEX "FinPriceAgreement_conceptId_idx" ON "FinPriceAgreement"("conceptId");
CREATE INDEX "FinPriceAgreement_ownerId_idx" ON "FinPriceAgreement"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "FinResponsibility_barrelId_ownerId_key" ON "FinResponsibility"("barrelId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "FinOperation_idempotencyKey_key" ON "FinOperation"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FinCharge_barrelId_idx" ON "FinCharge"("barrelId");

-- CreateIndex
CREATE INDEX "FinCharge_productionId_idx" ON "FinCharge"("productionId");

-- CreateIndex
CREATE INDEX "FinCharge_conceptId_barrelId_idx" ON "FinCharge"("conceptId", "barrelId");

-- CreateIndex
CREATE INDEX "FinObligation_ownerId_idx" ON "FinObligation"("ownerId");

-- CreateIndex
CREATE INDEX "FinObligation_chargeId_idx" ON "FinObligation"("chargeId");

-- CreateIndex
CREATE INDEX "FinObligation_dueDate_idx" ON "FinObligation"("dueDate");

-- CreateIndex
CREATE INDEX "FinAdjustment_obligationId_idx" ON "FinAdjustment"("obligationId");

-- CreateIndex
CREATE UNIQUE INDEX "FinPaymentMethod_name_key" ON "FinPaymentMethod"("name");

-- CreateIndex
CREATE UNIQUE INDEX "FinPayment_idempotencyKey_key" ON "FinPayment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "FinPayment_ownerId_idx" ON "FinPayment"("ownerId");

-- CreateIndex
CREATE INDEX "FinPayment_status_idx" ON "FinPayment"("status");

-- CreateIndex
CREATE INDEX "FinPayment_date_idx" ON "FinPayment"("date");

-- CreateIndex
CREATE INDEX "FinAllocation_paymentId_idx" ON "FinAllocation"("paymentId");

-- CreateIndex
CREATE INDEX "FinAllocation_obligationId_idx" ON "FinAllocation"("obligationId");

-- CreateIndex
CREATE INDEX "FinPaymentRequest_ownerId_idx" ON "FinPaymentRequest"("ownerId");

-- CreateIndex
CREATE INDEX "FinNote_ownerId_idx" ON "FinNote"("ownerId");

-- AddForeignKey
ALTER TABLE "FinPrice" ADD CONSTRAINT "FinPrice_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "FinConcept"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinPriceAgreement" ADD CONSTRAINT "FinPriceAgreement_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "FinConcept"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinResponsibility" ADD CONSTRAINT "FinResponsibility_barrelId_fkey" FOREIGN KEY ("barrelId") REFERENCES "Barrel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinResponsibility" ADD CONSTRAINT "FinResponsibility_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinTemplateItem" ADD CONSTRAINT "FinTemplateItem_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "FinTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinTemplateItem" ADD CONSTRAINT "FinTemplateItem_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "FinConcept"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinCharge" ADD CONSTRAINT "FinCharge_conceptId_fkey" FOREIGN KEY ("conceptId") REFERENCES "FinConcept"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinCharge" ADD CONSTRAINT "FinCharge_barrelId_fkey" FOREIGN KEY ("barrelId") REFERENCES "Barrel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinCharge" ADD CONSTRAINT "FinCharge_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "WineProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinObligation" ADD CONSTRAINT "FinObligation_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "FinCharge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinObligation" ADD CONSTRAINT "FinObligation_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinAdjustment" ADD CONSTRAINT "FinAdjustment_obligationId_fkey" FOREIGN KEY ("obligationId") REFERENCES "FinObligation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinPayment" ADD CONSTRAINT "FinPayment_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinAllocation" ADD CONSTRAINT "FinAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "FinPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinAllocation" ADD CONSTRAINT "FinAllocation_obligationId_fkey" FOREIGN KEY ("obligationId") REFERENCES "FinObligation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinPaymentRequest" ADD CONSTRAINT "FinPaymentRequest_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinPaymentRequestItem" ADD CONSTRAINT "FinPaymentRequestItem_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "FinPaymentRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinPaymentRequestItem" ADD CONSTRAINT "FinPaymentRequestItem_obligationId_fkey" FOREIGN KEY ("obligationId") REFERENCES "FinObligation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinNote" ADD CONSTRAINT "FinNote_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Integrity rules the application also enforces (defence in depth).
-- ---------------------------------------------------------------------------
ALTER TABLE "FinPrice" ADD CONSTRAINT "FinPrice_amount_chk" CHECK ("unitPriceMinor" >= 0 AND "currency" ~ '^[A-Z]{3}$');
ALTER TABLE "FinPriceAgreement" ADD CONSTRAINT "FinPriceAgreement_chk" CHECK (
  -- Either a fixed price or a percent discount, never both.
  (("unitPriceMinor" IS NOT NULL AND "unitPriceMinor" >= 0 AND "currency" ~ '^[A-Z]{3}$' AND "discountBp" IS NULL) OR
   ("discountBp" IS NOT NULL AND "discountBp" > 0 AND "discountBp" <= 10000 AND "unitPriceMinor" IS NULL AND "currency" IS NULL))
  -- No concept = the owner's general discount.
  AND ("conceptId" IS NOT NULL OR ("scope" = 'owner' AND "discountBp" IS NOT NULL))
  AND (
    ("scope" = 'owner' AND "ownerId" IS NOT NULL) OR
    ("scope" = 'barrel' AND "barrelId" IS NOT NULL) OR
    ("scope" = 'production' AND "productionId" IS NOT NULL)));
-- One active rule per concept (or general discount) and target.
CREATE UNIQUE INDEX "FinPriceAgreement_active_uq" ON "FinPriceAgreement"
  (COALESCE("conceptId", ''), "scope", COALESCE("ownerId", ''), COALESCE("barrelId", ''), COALESCE("productionId", '')) WHERE "endedAt" IS NULL;
ALTER TABLE "FinResponsibility" ADD CONSTRAINT "FinResponsibility_pct_chk" CHECK ("percent" > 0 AND "percent" <= 100);
ALTER TABLE "FinCharge" ADD CONSTRAINT "FinCharge_amount_chk" CHECK (
  "quantity" >= 0 AND "unitPriceMinor" >= 0 AND "originalMinor" >= 0 AND "discountMinor" >= 0
  AND "totalMinor" = "originalMinor" - "discountMinor" AND "totalMinor" >= 0 AND "currency" ~ '^[A-Z]{3}$');
-- The same recurring / production charge can exist only once while active.
CREATE UNIQUE INDEX "FinCharge_dedupe_uq" ON "FinCharge"("dedupeKey") WHERE "status" = 'active' AND "dedupeKey" IS NOT NULL;
ALTER TABLE "FinObligation" ADD CONSTRAINT "FinObligation_amount_chk" CHECK (
  "originalMinor" >= 0 AND "discountMinor" >= 0 AND "amountMinor" = "originalMinor" - "discountMinor" AND "amountMinor" >= 0
  AND "installmentNo" >= 1 AND "installmentNo" <= "installmentCount");
ALTER TABLE "FinAdjustment" ADD CONSTRAINT "FinAdjustment_amount_chk" CHECK ("amountMinor" <> 0 AND length(trim("reason")) > 0);
ALTER TABLE "FinPayment" ADD CONSTRAINT "FinPayment_amount_chk" CHECK ("amountMinor" > 0 AND "currency" ~ '^[A-Z]{3}$');
ALTER TABLE "FinAllocation" ADD CONSTRAINT "FinAllocation_amount_chk" CHECK (
  "amountMinor" > 0 AND "paymentAmountMinor" > 0 AND ("fxRate" IS NULL OR ("fxRate" > 0 AND "fxDate" IS NOT NULL AND length(trim(coalesce("fxSource", ''))) > 0)));
-- A payment is applied to the same obligation at most once while active.
CREATE UNIQUE INDEX "FinAllocation_active_uq" ON "FinAllocation"("paymentId", "obligationId") WHERE "reversedAt" IS NULL;
ALTER TABLE "FinPaymentRequest" ADD CONSTRAINT "FinPaymentRequest_amount_chk" CHECK ("amountMinor" > 0);
ALTER TABLE "FinPaymentRequestItem" ADD CONSTRAINT "FinPaymentRequestItem_amount_chk" CHECK ("amountMinor" > 0);

-- Same baseline as 20261130000000_lock_down_data_api: RLS on, no Data API privileges.
DO $$
DECLARE
  t text;
  has_roles boolean := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated');
BEGIN
  FOREACH t IN ARRAY ARRAY['FinConcept','FinPrice','FinPriceAgreement','FinResponsibility','FinTemplate','FinTemplateItem',
    'FinOperation','FinCharge','FinObligation','FinAdjustment','FinPaymentMethod','FinPayment','FinAllocation',
    'FinPaymentRequest','FinPaymentRequestItem','FinNote','FinSetting'] LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', current_schema(), t);
    IF has_roles THEN
      EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM anon, authenticated', current_schema(), t);
    END IF;
  END LOOP;
END $$;
-- ======== Fin del archivo de migración ========

-- Registro para Prisma (así `prisma migrate deploy` sabe que ya está aplicada).
INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
VALUES (gen_random_uuid()::text, 'e14d121cbc5fcd4dfc53ad8654cc311cc7d2e8bc9c4922f8f89d9cd7ad0d0f44', now(), '20261203000000_finance', NULL, NULL, now(), 1);

COMMIT;
