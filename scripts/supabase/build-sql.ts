// Builds the SQL files that Dirección pastes into the Supabase SQL Editor to apply the finance module
// by hand (docs/auditoria-2026-12/supabase/). Everything is generated from the real sources, nothing
// is copied by hand: the migration file itself and the catalog in prisma/finance-catalog.ts.
//
//   npx tsx scripts/supabase/build-sql.ts                → writes the files for schema "public"
//   renderAll("test_…")                                  → same SQL for a throwaway schema (rehearsal)
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CONCEPTS, PAYMENT_METHODS, TEMPLATES, WORKBOOK_DATE, WORKBOOK_NOTE } from "../../prisma/finance-catalog";

export const MIGRATION = "20261203000000_finance";
const PREVIOUS = "20261202000000_barrel_library";
const FIN_TABLES = ["FinConcept", "FinPrice", "FinPriceAgreement", "FinResponsibility", "FinTemplate", "FinTemplateItem", "FinOperation", "FinCharge", "FinObligation", "FinAdjustment", "FinPaymentMethod", "FinPayment", "FinAllocation", "FinPaymentRequest", "FinPaymentRequestItem", "FinNote", "FinSetting"];
const OPTIONAL = ["wax_seal", "labeling", "other_supplies"];

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const migrationSql = () => readFileSync(path.join(process.cwd(), "prisma", "migrations", MIGRATION, "migration.sql"), "utf8");
/** Same value `prisma migrate deploy` stores: sha256 of the migration file. */
export const migrationChecksum = () => createHash("sha256").update(migrationSql()).digest("hex");
const toMinor = (v: string) => {
  const [i, f = ""] = v.split(".");
  return (BigInt(i) * BigInt(100) + BigInt((f + "00").slice(0, 2))).toString();
};

function precheck(schema: string) {
  return `-- PASO 1 — VERIFICAR ANTES (solo lectura: no cambia nada)
-- Pegar todo en Supabase → SQL Editor → Run. Mirar la columna "ok": tiene que decir "si" en todas las filas.
SELECT 'tablas en ${schema}' AS control, count(*)::text AS resultado,
       CASE WHEN count(*) = 30 THEN 'si' ELSE 'REVISAR' END AS ok
  FROM pg_tables WHERE schemaname = ${q(schema)}
UNION ALL
SELECT 'tablas sin RLS o con permisos para anon/authenticated',
       count(*)::text, CASE WHEN count(*) = 0 THEN 'si' ELSE 'REVISAR' END
  FROM pg_tables t
 WHERE t.schemaname = ${q(schema)}
   AND (NOT t.rowsecurity
        OR EXISTS (SELECT 1 FROM information_schema.role_table_grants g
                    WHERE g.table_schema = t.schemaname AND g.table_name = t.tablename
                      AND g.grantee IN ('anon', 'authenticated')))
UNION ALL
SELECT 'migraciones aplicadas', count(*)::text, CASE WHEN count(*) = 6 THEN 'si' ELSE 'REVISAR' END
  FROM "${schema}"."_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
UNION ALL
SELECT 'ultima migracion aplicada', max(migration_name),
       CASE WHEN max(migration_name) = ${q(PREVIOUS)} THEN 'si' ELSE 'REVISAR' END
  FROM "${schema}"."_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
UNION ALL
SELECT 'finanzas todavia NO instalada', coalesce(to_regclass(${q(`"${schema}"."FinConcept"`)})::text, 'no existe'),
       CASE WHEN to_regclass(${q(`"${schema}"."FinConcept"`)}) IS NULL THEN 'si' ELSE 'YA ESTA INSTALADA' END
UNION ALL
SELECT 'clientes (solo cantidad)', count(*)::text, 'info' FROM "${schema}"."Customer"
UNION ALL
SELECT 'barricas (solo cantidad)', count(*)::text, 'info' FROM "${schema}"."Barrel"
UNION ALL
SELECT 'vinos (solo cantidad)', count(*)::text, 'info' FROM "${schema}"."WineProject";
`;
}

function migration(schema: string) {
  return `-- PASO 2 — INSTALAR EL MÓDULO DE FINANZAS (migración ${MIGRATION})
-- Pegar todo en Supabase → SQL Editor → Run. Corre como UNA sola transacción:
-- si algo falla, no queda nada a medias (la base vuelve a como estaba).
-- Solo AGREGA ${FIN_TABLES.length} tablas nuevas (Fin…). No modifica ni borra tablas ni datos existentes.
-- Si ya estaba instalada, se detiene con un mensaje y no hace nada.

BEGIN;
SET LOCAL search_path TO "${schema}";

DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = ${q(MIGRATION)}) OR to_regclass('"FinConcept"') IS NOT NULL THEN
    RAISE EXCEPTION 'La migracion ${MIGRATION} ya esta aplicada. No se hizo nada.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE migration_name = ${q(PREVIOUS)} AND finished_at IS NOT NULL AND rolled_back_at IS NULL) THEN
    RAISE EXCEPTION 'Falta la migracion anterior ${PREVIOUS}. No se hizo nada.';
  END IF;
END
$guard$;

-- ======== Contenido exacto de prisma/migrations/${MIGRATION}/migration.sql ========
${migrationSql().trimEnd()}
-- ======== Fin del archivo de migración ========

-- Registro para Prisma (así \`prisma migrate deploy\` sabe que ya está aplicada).
INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
VALUES (gen_random_uuid()::text, ${q(migrationChecksum())}, now(), ${q(MIGRATION)}, NULL, NULL, now(), 1);

COMMIT;
`;
}

function catalog(schema: string) {
  const concepts = CONCEPTS.map(
    (c, i) =>
      `  (gen_random_uuid()::text, ${q(c.key)}, ${q(c.name)}, ${q(c.description)}, ${q(c.category)}, ${q(c.unit)}, ${q(c.attachTo)}, ${q(c.billingFrequency)}, ${q(c.billingTrigger)}, ${q(c.quantitySource)}, ${c.defaultQuantity}, ${c.customerVisible}, ${q(c.internalNotes)}, ${(i + 1) * 10}, now())`
  ).join(",\n");
  const prices = CONCEPTS.map((c) => `  (${q(c.key)}, ${toMinor(c.priceUsd)})`).join(",\n");
  const templates = TEMPLATES.map((t) => {
    const items = t.keys.map((k, n) => `    (${q(k)}, ${n}, ${!OPTIONAL.includes(k)})`).join(",\n");
    return `-- Plantilla: ${t.name}
WITH t AS (
  INSERT INTO "FinTemplate" (id, name, description, "appliesTo", active, "updatedAt")
  SELECT gen_random_uuid()::text, ${q(t.name)}, ${q(t.description)}, 'production', true, now()
   WHERE NOT EXISTS (SELECT 1 FROM "FinTemplate" WHERE name = ${q(t.name)})
  RETURNING id
)
INSERT INTO "FinTemplateItem" (id, "templateId", "conceptId", "sortOrder", quantity, included, installments, "installmentIntervalMonths", "dueOffsetDays", estimated)
SELECT gen_random_uuid()::text, t.id, c.id, v.ord, NULL, v.included, 1, 1, NULL, false
  FROM t CROSS JOIN (VALUES
${items}
  ) AS v(key, ord, included)
  JOIN "FinConcept" c ON c.key = v.key;`;
  }).join("\n\n");
  const methods = PAYMENT_METHODS.map((m, i) => `  (gen_random_uuid()::text, ${q(m)}, ${(i + 1) * 10})`).join(",\n");
  return `-- PASO 3 — CARGAR EL CATÁLOGO INICIAL DE FINANZAS
-- Hacer DESPUÉS del paso 2. Pegar todo en Supabase → SQL Editor → Run.
-- Es lo mismo que \`npm run db:finance\`: ${CONCEPTS.length} conceptos con su precio (USD, sin IVA, de la planilla
-- del ${WORKBOOK_DATE}), ${TEMPLATES.length} plantillas y ${PAYMENT_METHODS.length} medios de pago.
-- NO crea clientes, cargos, pagos ni saldos.
-- Se puede correr más de una vez: lo que ya existe no se toca ni se duplica.

BEGIN;
SET LOCAL search_path TO "${schema}";

DO $guard$
BEGIN
  IF to_regclass('"FinConcept"') IS NULL THEN
    RAISE EXCEPTION 'Primero hay que hacer el paso 2 (instalar finanzas). No se hizo nada.';
  END IF;
END
$guard$;

-- Conceptos
INSERT INTO "FinConcept" (id, key, name, description, category, unit, "attachTo", "billingFrequency", "billingTrigger", "quantitySource", "defaultQuantity", "customerVisible", "internalNotes", "sortOrder", "updatedAt")
VALUES
${concepts}
ON CONFLICT (key) DO NOTHING;

-- Precio inicial de cada concepto (solo si el concepto todavía no tiene ningún precio)
INSERT INTO "FinPrice" (id, "conceptId", version, currency, "unitPriceMinor", "effectiveFrom", note)
SELECT gen_random_uuid()::text, c.id, 1, 'USD', v.minor, DATE ${q(WORKBOOK_DATE)}, ${q(WORKBOOK_NOTE)}
  FROM (VALUES
${prices}
  ) AS v(key, minor)
  JOIN "FinConcept" c ON c.key = v.key
 WHERE NOT EXISTS (SELECT 1 FROM "FinPrice" p WHERE p."conceptId" = c.id);

${templates}

-- Medios de pago
INSERT INTO "FinPaymentMethod" (id, name, "sortOrder")
VALUES
${methods}
ON CONFLICT (name) DO NOTHING;

COMMIT;
`;
}

function postcheck(schema: string) {
  const list = FIN_TABLES.map(q).join(", ");
  const expected = (k: string) => CONCEPTS.find((c) => c.key === k)!;
  return `-- PASO 4 — VERIFICAR DESPUÉS (solo lectura: no cambia nada)
-- Pegar todo en Supabase → SQL Editor → Run. La columna "ok" tiene que decir "si" en todas las filas.
SELECT 'migracion de finanzas registrada' AS control, count(*)::text AS resultado,
       CASE WHEN count(*) = 1 THEN 'si' ELSE 'REVISAR' END AS ok
  FROM "${schema}"."_prisma_migrations" WHERE migration_name = ${q(MIGRATION)} AND finished_at IS NOT NULL
UNION ALL
SELECT 'migraciones aplicadas en total', count(*)::text, CASE WHEN count(*) = 7 THEN 'si' ELSE 'REVISAR' END
  FROM "${schema}"."_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
UNION ALL
SELECT 'tablas en ${schema}', count(*)::text, CASE WHEN count(*) = ${30 + FIN_TABLES.length} THEN 'si' ELSE 'REVISAR' END
  FROM pg_tables WHERE schemaname = ${q(schema)}
UNION ALL
SELECT 'tablas de finanzas', count(*)::text, CASE WHEN count(*) = ${FIN_TABLES.length} THEN 'si' ELSE 'REVISAR' END
  FROM pg_tables WHERE schemaname = ${q(schema)} AND tablename IN (${list})
UNION ALL
SELECT 'tablas sin RLS o con permisos para anon/authenticated', count(*)::text,
       CASE WHEN count(*) = 0 THEN 'si' ELSE 'REVISAR' END
  FROM pg_tables t
 WHERE t.schemaname = ${q(schema)}
   AND (NOT t.rowsecurity
        OR EXISTS (SELECT 1 FROM information_schema.role_table_grants g
                    WHERE g.table_schema = t.schemaname AND g.table_name = t.tablename
                      AND g.grantee IN ('anon', 'authenticated')))
UNION ALL
SELECT 'conceptos del catalogo', count(*)::text, CASE WHEN count(*) >= ${CONCEPTS.length} THEN 'si' ELSE 'REVISAR' END
  FROM "${schema}"."FinConcept" WHERE key IN (${CONCEPTS.map((c) => q(c.key)).join(", ")})
UNION ALL
SELECT 'conceptos sin precio', count(*)::text, CASE WHEN count(*) = 0 THEN 'si' ELSE 'REVISAR' END
  FROM "${schema}"."FinConcept" c WHERE NOT EXISTS (SELECT 1 FROM "${schema}"."FinPrice" p WHERE p."conceptId" = c.id)
UNION ALL
SELECT 'precio de la barrica (USD)', (p."unitPriceMinor" / 100.0)::text,
       CASE WHEN p."unitPriceMinor" = ${toMinor(expected("barrel_purchase").priceUsd)} THEN 'si' ELSE 'REVISAR' END
  FROM "${schema}"."FinPrice" p JOIN "${schema}"."FinConcept" c ON c.id = p."conceptId"
 WHERE c.key = 'barrel_purchase' AND p.version = 1
UNION ALL
SELECT 'plantillas', count(*)::text, CASE WHEN count(*) >= ${TEMPLATES.length} THEN 'si' ELSE 'REVISAR' END
  FROM "${schema}"."FinTemplate" WHERE name IN (${TEMPLATES.map((t) => q(t.name)).join(", ")})
UNION ALL
SELECT 'renglones de plantillas', count(*)::text,
       CASE WHEN count(*) = ${TEMPLATES.reduce((n, t) => n + t.keys.length, 0)} THEN 'si' ELSE 'REVISAR' END
  FROM "${schema}"."FinTemplateItem" i JOIN "${schema}"."FinTemplate" t ON t.id = i."templateId"
 WHERE t.name IN (${TEMPLATES.map((t) => q(t.name)).join(", ")})
UNION ALL
SELECT 'medios de pago', count(*)::text, CASE WHEN count(*) >= ${PAYMENT_METHODS.length} THEN 'si' ELSE 'REVISAR' END
  FROM "${schema}"."FinPaymentMethod" WHERE name IN (${PAYMENT_METHODS.map(q).join(", ")})
UNION ALL
SELECT 'cargos y pagos (deben ser 0 al empezar)',
       ((SELECT count(*) FROM "${schema}"."FinCharge") + (SELECT count(*) FROM "${schema}"."FinPayment"))::text, 'info'
UNION ALL
SELECT 'clientes (solo cantidad, igual que en el paso 1)', count(*)::text, 'info' FROM "${schema}"."Customer"
UNION ALL
SELECT 'barricas (solo cantidad, igual que en el paso 1)', count(*)::text, 'info' FROM "${schema}"."Barrel"
UNION ALL
SELECT 'vinos (solo cantidad, igual que en el paso 1)', count(*)::text, 'info' FROM "${schema}"."WineProject";
`;
}

export function renderAll(schema: string) {
  return {
    "1-verificar-antes.sql": precheck(schema),
    "2-instalar-finanzas.sql": migration(schema),
    "3-catalogo-finanzas.sql": catalog(schema),
    "4-verificar-despues.sql": postcheck(schema),
  };
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/supabase/build-sql.ts")) {
  const out = path.join(process.cwd(), "docs", "auditoria-2026-12", "supabase");
  mkdirSync(out, { recursive: true });
  // CRLF so the files read cleanly in Windows Notepad.
  for (const [name, sql] of Object.entries(renderAll("public"))) writeFileSync(path.join(out, name), sql.replace(/\r?\n/g, "\r\n"));
  console.log(`Escrito en ${out} (checksum ${migrationChecksum()})`);
}
