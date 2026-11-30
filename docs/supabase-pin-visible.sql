-- =====================================================================
-- Barricas · PIN visible para Dirección — script para el SQL Editor de Supabase
-- Pegá TODO este archivo en Supabase > SQL Editor > New query y tocá "Run".
-- Solo AGREGA una columna vacía. No borra ni cambia nada existente.
-- =====================================================================

ALTER TABLE "Barrel" ADD COLUMN IF NOT EXISTS "pinEncrypted" TEXT;

INSERT INTO "_prisma_migrations" (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
SELECT gen_random_uuid()::text, 'manual-supabase-sql-editor', '20261127010000_barrel_pin_visible', now(), now(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = '20261127010000_barrel_pin_visible');

-- Verificación: tiene que devolver una fila con "pinEncrypted".
SELECT column_name FROM information_schema.columns WHERE table_name = 'Barrel' AND column_name = 'pinEncrypted';
