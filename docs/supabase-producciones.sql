-- =====================================================================
-- Barricas · Producciones de vino — script para el SQL Editor de Supabase
-- Pegá TODO este archivo en Supabase > SQL Editor > New query y tocá "Run".
-- Es seguro: solo AGREGA columnas y copia datos existentes. No borra nada.
-- Si algo no cuadra, se cancela solo y la base queda como estaba.
-- =====================================================================

-- Independent wine productions per barrel.
--
-- The barrel becomes the permanent entity and every WineProject is one wine
-- ("producción") made in it. Non-destructive: only ADDs columns/indexes and
-- backfills them from existing rows. No row is deleted, no existing column is
-- changed, and no production record is created (each existing WineProject
-- simply becomes the current production of its barrel), so there is nothing
-- that could be duplicated if the backfill statements run again.
--
-- Rollback (manual, only before any new production has been started):
--   ALTER TABLE "WineProject" DROP CONSTRAINT "WineProject_barrelId_fkey";
--   DROP INDEX "WineProject_barrelId_idx"; DROP INDEX "Barrel_publicToken_key";
--   ALTER TABLE "WineProject" DROP COLUMN "barrelId", DROP COLUMN "agingEndDate", DROP COLUMN "closingNote";
--   ALTER TABLE "Barrel" DROP COLUMN "publicToken";
--   DELETE FROM "_prisma_migrations" WHERE migration_name = '20261127000000_wine_productions';
-- See docs/producciones.md for the full procedure (and when NOT to roll back).

-- 1. New production columns (all optional: no new mandatory data entry).
ALTER TABLE "WineProject" ADD COLUMN IF NOT EXISTS "agingEndDate" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "barrelId" TEXT,
ADD COLUMN IF NOT EXISTS "closingNote" TEXT;

-- 2. Link every existing wine to the barrel that holds it. A project with
-- several barrels is linked to its first one (the barrel the public page has
-- always shown). Only rows still unlinked are touched.
UPDATE "WineProject" p
SET "barrelId" = first_barrel."id"
FROM (
  SELECT DISTINCT ON (b."projectId") b."projectId", b."id"
  FROM "Barrel" b
  ORDER BY b."projectId", b."createdAt" ASC, b."id" ASC
) AS first_barrel
WHERE first_barrel."projectId" = p."id" AND p."barrelId" IS NULL;

-- 3. The public NFC/QR token moves to the permanent barrel, keeping its exact
-- value so every printed card and shared URL keeps working. The first barrel of
-- each project inherits the project's token; any further barrel of the same
-- project (never shown by the public page) gets a fresh random token.
ALTER TABLE "Barrel" ADD COLUMN IF NOT EXISTS "publicToken" TEXT;

UPDATE "Barrel" b
SET "publicToken" = p."publicToken"
FROM "WineProject" p
WHERE p."barrelId" = b."id" AND b."projectId" = p."id" AND b."publicToken" IS NULL;

UPDATE "Barrel"
SET "publicToken" = replace(gen_random_uuid()::text, '-', '')
WHERE "publicToken" IS NULL;

ALTER TABLE "Barrel" ALTER COLUMN "publicToken" SET NOT NULL;

-- 4. Indexes and constraints.
CREATE INDEX IF NOT EXISTS "WineProject_barrelId_idx" ON "WineProject"("barrelId");
CREATE UNIQUE INDEX IF NOT EXISTS "Barrel_publicToken_key" ON "Barrel"("publicToken");

DO $$
BEGIN
  -- Scoped to THIS schema's table (pg_constraint is database-wide).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WineProject_barrelId_fkey' AND conrelid = '"WineProject"'::regclass) THEN
    ALTER TABLE "WineProject" ADD CONSTRAINT "WineProject_barrelId_fkey"
      FOREIGN KEY ("barrelId") REFERENCES "Barrel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 5. Integrity checks: abort (and roll the whole migration back) if the
-- backfill left anything inconsistent.
DO $$
DECLARE bad integer;
BEGIN
  -- Every barrel's current wine must be linked to some barrel.
  SELECT count(*) INTO bad FROM "Barrel" b JOIN "WineProject" p ON p."id" = b."projectId" WHERE p."barrelId" IS NULL;
  IF bad > 0 THEN RAISE EXCEPTION 'wine_productions: % current wine(s) without barrelId', bad; END IF;
  -- Every barrel must have a public token.
  SELECT count(*) INTO bad FROM "Barrel" WHERE "publicToken" IS NULL OR "publicToken" = '';
  IF bad > 0 THEN RAISE EXCEPTION 'wine_productions: % barrel(s) without publicToken', bad; END IF;
  -- Every project that had a barrel keeps its old token reachable through that barrel.
  SELECT count(*) INTO bad FROM "WineProject" p JOIN "Barrel" b ON b."id" = p."barrelId"
    WHERE b."projectId" = p."id" AND b."publicToken" <> p."publicToken";
  IF bad > 0 THEN RAISE EXCEPTION 'wine_productions: % barrel token(s) differ from their project token', bad; END IF;
END $$;

-- ---------------------------------------------------------------------
-- Registro para Prisma (así `npm run db:migrate` no intenta repetirla;
-- aunque la repitiera, no rompe nada).
-- ---------------------------------------------------------------------
INSERT INTO "_prisma_migrations" (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
SELECT gen_random_uuid()::text, 'manual-supabase-sql-editor', '20261127000000_wine_productions', now(), now(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261127000000_wine_productions');

-- ---------------------------------------------------------------------
-- Verificación: tiene que mostrar 0 en las dos últimas columnas.
-- ---------------------------------------------------------------------
SELECT
  (SELECT count(*) FROM "Barrel")                                   AS barricas,
  (SELECT count(*) FROM "WineProject")                              AS vinos,
  (SELECT count(*) FROM "Barrel" b JOIN "WineProject" p ON p.id = b."projectId"
     WHERE p."barrelId" IS NULL)                                    AS vinos_sin_barrica_DEBE_SER_0,
  (SELECT count(*) FROM "WineProject" p JOIN "Barrel" b ON b.id = p."barrelId"
     WHERE b."projectId" = p.id AND b."publicToken" <> p."publicToken") AS links_cambiados_DEBE_SER_0;
