-- PASO 1 — VERIFICAR ANTES (solo lectura: no cambia nada)
-- Pegar todo en Supabase → SQL Editor → Run. Mirar la columna "ok": tiene que decir "si" en todas las filas.
SELECT 'tablas en public' AS control, count(*)::text AS resultado,
       CASE WHEN count(*) = 30 THEN 'si' ELSE 'REVISAR' END AS ok
  FROM pg_tables WHERE schemaname = 'public'
UNION ALL
SELECT 'tablas sin RLS o con permisos para anon/authenticated',
       count(*)::text, CASE WHEN count(*) = 0 THEN 'si' ELSE 'REVISAR' END
  FROM pg_tables t
 WHERE t.schemaname = 'public'
   AND (NOT t.rowsecurity
        OR EXISTS (SELECT 1 FROM information_schema.role_table_grants g
                    WHERE g.table_schema = t.schemaname AND g.table_name = t.tablename
                      AND g.grantee IN ('anon', 'authenticated')))
UNION ALL
SELECT 'migraciones aplicadas', count(*)::text, CASE WHEN count(*) = 6 THEN 'si' ELSE 'REVISAR' END
  FROM "public"."_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
UNION ALL
SELECT 'ultima migracion aplicada', max(migration_name),
       CASE WHEN max(migration_name) = '20261202000000_barrel_library' THEN 'si' ELSE 'REVISAR' END
  FROM "public"."_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
UNION ALL
SELECT 'finanzas todavia NO instalada', coalesce(to_regclass('"public"."FinConcept"')::text, 'no existe'),
       CASE WHEN to_regclass('"public"."FinConcept"') IS NULL THEN 'si' ELSE 'YA ESTA INSTALADA' END
UNION ALL
SELECT 'clientes (solo cantidad)', count(*)::text, 'info' FROM "public"."Customer"
UNION ALL
SELECT 'barricas (solo cantidad)', count(*)::text, 'info' FROM "public"."Barrel"
UNION ALL
SELECT 'vinos (solo cantidad)', count(*)::text, 'info' FROM "public"."WineProject";
