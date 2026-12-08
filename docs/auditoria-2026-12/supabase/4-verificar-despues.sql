-- PASO 4 — VERIFICAR DESPUÉS (solo lectura: no cambia nada)
-- Pegar todo en Supabase → SQL Editor → Run. La columna "ok" tiene que decir "si" en todas las filas.
SELECT 'migracion de finanzas registrada' AS control, count(*)::text AS resultado,
       CASE WHEN count(*) = 1 THEN 'si' ELSE 'REVISAR' END AS ok
  FROM "public"."_prisma_migrations" WHERE migration_name = '20261203000000_finance' AND finished_at IS NOT NULL
UNION ALL
SELECT 'migraciones aplicadas en total', count(*)::text, CASE WHEN count(*) = 7 THEN 'si' ELSE 'REVISAR' END
  FROM "public"."_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
UNION ALL
SELECT 'tablas en public', count(*)::text, CASE WHEN count(*) = 47 THEN 'si' ELSE 'REVISAR' END
  FROM pg_tables WHERE schemaname = 'public'
UNION ALL
SELECT 'tablas de finanzas', count(*)::text, CASE WHEN count(*) = 17 THEN 'si' ELSE 'REVISAR' END
  FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('FinConcept', 'FinPrice', 'FinPriceAgreement', 'FinResponsibility', 'FinTemplate', 'FinTemplateItem', 'FinOperation', 'FinCharge', 'FinObligation', 'FinAdjustment', 'FinPaymentMethod', 'FinPayment', 'FinAllocation', 'FinPaymentRequest', 'FinPaymentRequestItem', 'FinNote', 'FinSetting')
UNION ALL
SELECT 'tablas sin RLS o con permisos para anon/authenticated', count(*)::text,
       CASE WHEN count(*) = 0 THEN 'si' ELSE 'REVISAR' END
  FROM pg_tables t
 WHERE t.schemaname = 'public'
   AND (NOT t.rowsecurity
        OR EXISTS (SELECT 1 FROM information_schema.role_table_grants g
                    WHERE g.table_schema = t.schemaname AND g.table_name = t.tablename
                      AND g.grantee IN ('anon', 'authenticated')))
UNION ALL
SELECT 'conceptos del catalogo', count(*)::text, CASE WHEN count(*) >= 10 THEN 'si' ELSE 'REVISAR' END
  FROM "public"."FinConcept" WHERE key IN ('barrel_purchase', 'renovadores', 'wine_liter', 'maintenance', 'bottle', 'cork', 'bottling_service', 'wax_seal', 'labeling', 'other_supplies')
UNION ALL
SELECT 'conceptos sin precio', count(*)::text, CASE WHEN count(*) = 0 THEN 'si' ELSE 'REVISAR' END
  FROM "public"."FinConcept" c WHERE NOT EXISTS (SELECT 1 FROM "public"."FinPrice" p WHERE p."conceptId" = c.id)
UNION ALL
SELECT 'precio de la barrica (USD)', (p."unitPriceMinor" / 100.0)::text,
       CASE WHEN p."unitPriceMinor" = 190736 THEN 'si' ELSE 'REVISAR' END
  FROM "public"."FinPrice" p JOIN "public"."FinConcept" c ON c.id = p."conceptId"
 WHERE c.key = 'barrel_purchase' AND p.version = 1
UNION ALL
SELECT 'plantillas', count(*)::text, CASE WHEN count(*) >= 3 THEN 'si' ELSE 'REVISAR' END
  FROM "public"."FinTemplate" WHERE name IN ('Año 1 — barrica nueva', 'Años 2 y 3 — barrica reutilizada', 'Año 4 — con renovadores')
UNION ALL
SELECT 'renglones de plantillas', count(*)::text,
       CASE WHEN count(*) = 26 THEN 'si' ELSE 'REVISAR' END
  FROM "public"."FinTemplateItem" i JOIN "public"."FinTemplate" t ON t.id = i."templateId"
 WHERE t.name IN ('Año 1 — barrica nueva', 'Años 2 y 3 — barrica reutilizada', 'Año 4 — con renovadores')
UNION ALL
SELECT 'medios de pago', count(*)::text, CASE WHEN count(*) >= 2 THEN 'si' ELSE 'REVISAR' END
  FROM "public"."FinPaymentMethod" WHERE name IN ('Transferencia bancaria', 'Efectivo')
UNION ALL
SELECT 'cargos y pagos (deben ser 0 al empezar)',
       ((SELECT count(*) FROM "public"."FinCharge") + (SELECT count(*) FROM "public"."FinPayment"))::text, 'info'
UNION ALL
SELECT 'clientes (solo cantidad, igual que en el paso 1)', count(*)::text, 'info' FROM "public"."Customer"
UNION ALL
SELECT 'barricas (solo cantidad, igual que en el paso 1)', count(*)::text, 'info' FROM "public"."Barrel"
UNION ALL
SELECT 'vinos (solo cantidad, igual que en el paso 1)', count(*)::text, 'info' FROM "public"."WineProject";
