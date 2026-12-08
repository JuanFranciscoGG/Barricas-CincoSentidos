-- ============================================================================
-- BORRADOR — NO APLICAR. No es una migración de Prisma y no está en prisma/migrations.
-- Esquema tentativo para persistir lo que importe la planilla en la fase 2.
-- Se ajustará después de revisar la planilla real (columnas, identificadores, monedas).
-- ============================================================================

-- Cada importación (auditoría y posibilidad de revertir una carga).
CREATE TABLE "FinanceImport" (
  "id"          TEXT PRIMARY KEY,
  "source"      TEXT NOT NULL,              -- p. ej. "excel"
  "fileName"    TEXT,
  "asOf"        DATE,                       -- «información actualizada al»
  "importedById" TEXT,                      -- User (owner_admin)
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "FinanceCharge" (
  "id"            TEXT PRIMARY KEY,
  "source"        TEXT NOT NULL,
  "externalId"    TEXT NOT NULL,            -- id estable de la fila en la planilla
  "barrelId"      TEXT NOT NULL REFERENCES "Barrel"("id"),
  "productionId"  TEXT REFERENCES "WineProject"("id"),   -- opcional (embotellado de un vino)
  "conceptKey"    TEXT NOT NULL,
  "conceptLabel"  TEXT NOT NULL,
  "description"   TEXT,
  "periodLabel"   TEXT,
  "periodStart"   DATE,
  "periodEnd"     DATE,
  "amountMinor"   BIGINT NOT NULL CHECK ("amountMinor" > 0),
  "currency"      CHAR(3) NOT NULL,
  "issueDate"     DATE,
  "dueDate"       DATE,
  "reportedPaidMinor" BIGINT,
  "void"          BOOLEAN NOT NULL DEFAULT false,
  "lastImportId"  TEXT REFERENCES "FinanceImport"("id"),
  "updatedAt"     TIMESTAMP(3) NOT NULL,
  UNIQUE ("source", "externalId")          -- reimportar actualiza, no duplica
);

-- Responsabilidad individual (sin filas = cargo de la barrica completa). Sin porcentajes.
CREATE TABLE "FinanceChargeOwner" (
  "chargeId" TEXT NOT NULL REFERENCES "FinanceCharge"("id") ON DELETE CASCADE,
  "ownerId"  TEXT NOT NULL REFERENCES "Owner"("id"),
  PRIMARY KEY ("chargeId", "ownerId")
);

CREATE TABLE "FinancePayment" (
  "id"           TEXT PRIMARY KEY,
  "source"       TEXT NOT NULL,
  "externalId"   TEXT NOT NULL,
  "barrelId"     TEXT NOT NULL REFERENCES "Barrel"("id"),
  "date"         DATE,
  "amountMinor"  BIGINT NOT NULL CHECK ("amountMinor" > 0),
  "currency"     CHAR(3) NOT NULL,
  "method"       TEXT,
  "reference"    TEXT,
  "void"         BOOLEAN NOT NULL DEFAULT false,
  "lastImportId" TEXT REFERENCES "FinanceImport"("id"),
  "updatedAt"    TIMESTAMP(3) NOT NULL,
  UNIQUE ("source", "externalId")
);

CREATE TABLE "FinancePaymentOwner" (
  "paymentId" TEXT NOT NULL REFERENCES "FinancePayment"("id") ON DELETE CASCADE,
  "ownerId"   TEXT NOT NULL REFERENCES "Owner"("id"),
  PRIMARY KEY ("paymentId", "ownerId")
);

-- Varios pagos por cargo y un pago repartido entre cargos (misma moneda, validado al importar).
CREATE TABLE "FinanceAllocation" (
  "paymentId"   TEXT NOT NULL REFERENCES "FinancePayment"("id") ON DELETE CASCADE,
  "chargeId"    TEXT NOT NULL REFERENCES "FinanceCharge"("id") ON DELETE CASCADE,
  "amountMinor" BIGINT NOT NULL CHECK ("amountMinor" > 0),
  PRIMARY KEY ("paymentId", "chargeId")
);

CREATE INDEX "FinanceCharge_barrelId_idx"  ON "FinanceCharge"("barrelId");
CREATE INDEX "FinancePayment_barrelId_idx" ON "FinancePayment"("barrelId");
