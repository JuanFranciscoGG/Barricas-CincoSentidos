-- =====================================================================
-- Barricas · Botellas estimadas — script para el SQL Editor de Supabase
-- Pegá TODO este archivo en Supabase > SQL Editor > New query y tocá "Run".
-- 1) Agrega la opción "cantidad estimada" (no cambia ningún dato existente).
-- 2) En la barrica CS-EJEMPLO cambia el embotellado del vino actual
--    de 300 a 280 botellas y lo marca como estimado.
-- =====================================================================

ALTER TABLE "BottlingRecord" ADD COLUMN IF NOT EXISTS "bottleCountEstimated" BOOLEAN NOT NULL DEFAULT false;

INSERT INTO "_prisma_migrations" (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
SELECT gen_random_uuid()::text, 'manual-supabase-sql-editor', '20261129000000_bottle_count_estimated', now(), now(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261129000000_bottle_count_estimated');

UPDATE "BottlingRecord"
SET "bottleCount" = 280, "bottleCountEstimated" = true
WHERE id = (
  SELECT br.id FROM "BottlingRecord" br
  JOIN "Barrel" b ON b."projectId" = br."projectId"
  WHERE b.number = 'CS-EJEMPLO'
  ORDER BY br."bottlingDate" DESC, br."createdAt" DESC
  LIMIT 1
);

-- Verificación: tiene que mostrar CS-EJEMPLO · 280 · true
SELECT b.number AS barrica, br."bottleCount" AS botellas, br."bottleCountEstimated" AS estimadas
FROM "BottlingRecord" br JOIN "Barrel" b ON b."projectId" = br."projectId"
WHERE b.number = 'CS-EJEMPLO'
ORDER BY br."bottlingDate" DESC LIMIT 1;
