// Rehearses the Supabase SQL files on a THROWAWAY schema shaped like the real database (the 6 earlier
// migrations + _prisma_migrations). Never touches `public`. The schema is dropped at the end.
//   npx tsx scripts/supabase/rehearse.ts
import "dotenv/config";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { SUPABASE_CA } from "../../src/lib/supabase-ca";
import { newTestSchemaName } from "../../src/lib/test-db";
import { MIGRATION, renderAll } from "./build-sql";

async function main() {
  const u = new URL(process.env.DIRECT_URL!);
  u.searchParams.delete("pgbouncer");
  u.searchParams.delete("schema");
  const c = new Client({ connectionString: u.toString(), ssl: { ca: SUPABASE_CA } });
  await c.connect();
  const schema = newTestSchemaName();
  const files = renderAll(schema);
  const run = async (name: keyof typeof files) => {
    const res = await c.query(files[name]);
    const last = Array.isArray(res) ? res[res.length - 1] : res;
    return last.rows as { control: string; resultado: string; ok: string }[];
  };
  const showAndCheck = (title: string, rows: { control: string; resultado: string; ok: string }[]) => {
    console.log(`\n${title}`);
    for (const r of rows) console.log(`  ${r.ok.padEnd(8)} ${r.control}: ${r.resultado}`);
    const bad = rows.filter((r) => r.ok !== "si" && r.ok !== "info");
    assert.equal(bad.length, 0, `${title}: ${JSON.stringify(bad)}`);
  };
  try {
    // Shape the schema like the real database before the finance migration.
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.query(`SET search_path TO "${schema}"`);
    const root = path.join(process.cwd(), "prisma", "migrations");
    const earlier = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name < MIGRATION).map((d) => d.name).sort();
    for (const dir of earlier) await c.query(readFileSync(path.join(root, dir, "migration.sql"), "utf8"));
    await c.query(`CREATE TABLE "_prisma_migrations" (id varchar(36) PRIMARY KEY, checksum varchar(64) NOT NULL, finished_at timestamptz,
      migration_name varchar(255) NOT NULL, logs text, rolled_back_at timestamptz, started_at timestamptz NOT NULL DEFAULT now(), applied_steps_count integer NOT NULL DEFAULT 0)`);
    await c.query(`ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY`); // as in the real public schema
    for (const m of earlier) await c.query(`INSERT INTO "_prisma_migrations" VALUES (gen_random_uuid()::text, 'x', now(), $1, NULL, NULL, now(), 1)`, [m]);
    await c.query(`INSERT INTO "Customer" (id, name, email) VALUES ('c1', 'Cliente Ensayo', 'ensayo@example.test')`);
    await c.query(`RESET search_path`);

    showAndCheck("PASO 1 (antes)", await run("1-verificar-antes.sql"));
    await run("2-instalar-finanzas.sql");
    await run("3-catalogo-finanzas.sql");
    showAndCheck("PASO 4 (después)", await run("4-verificar-despues.sql"));

    // Running step 2 again must stop and change nothing.
    await assert.rejects(run("2-instalar-finanzas.sql"), /ya esta aplicada/);
    await c.query("ROLLBACK").catch(() => {});
    // Running step 3 again must not duplicate anything.
    const count = async () =>
      (await c.query(`SELECT (SELECT count(*) FROM "${schema}"."FinConcept") a, (SELECT count(*) FROM "${schema}"."FinPrice") b,
        (SELECT count(*) FROM "${schema}"."FinTemplate") t, (SELECT count(*) FROM "${schema}"."FinTemplateItem") i, (SELECT count(*) FROM "${schema}"."FinPaymentMethod") m`)).rows[0];
    const before = await count();
    await run("3-catalogo-finanzas.sql");
    assert.deepEqual(await count(), before);
    console.log("\nRepetir paso 2: se detiene sin cambios. Repetir paso 3: no duplica nada.", before);

    // The app's own seed (npm run db:finance) must find everything already there.
    process.env.DATABASE_URL = process.env.DIRECT_URL;
    process.env.DATABASE_SCHEMA = schema;
    process.env.DATABASE_POOL_MAX = "2";
    const { prisma } = await import("../../src/lib/prisma");
    const { seedFinanceCatalog } = await import("../../prisma/finance-catalog");
    const s = await seedFinanceCatalog(prisma);
    assert.deepEqual(s, { concepts: 0, prices: 0, templates: 0, methods: 0 });
    // And the app reads the catalog back with its own client.
    const concepts = await prisma.finConcept.findMany({ include: { prices: true }, orderBy: { sortOrder: "asc" } });
    console.log("npm run db:finance sobre el resultado: nada nuevo →", s);
    console.log("Leído por la app:", concepts.map((x) => `${x.name} ${Number(x.prices[0].unitPriceMinor) / 100}`).join(", "));
    await prisma.$disconnect();
    console.log("\nENSAYO OK");
  } finally {
    await c.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    await c.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
