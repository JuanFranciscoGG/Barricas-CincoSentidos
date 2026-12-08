// Run with: npm test
// Validates prisma/migrations/20261127000000_wine_productions on data shaped like the database
// BEFORE the migration: applies only the earlier migrations to a throwaway schema, inserts legacy
// rows, then runs the new migration (twice, to prove it is safe to repeat). Never touches `public`.
import "dotenv/config";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { SUPABASE_CA } from "./supabase-ca";
import { newTestSchemaName } from "./test-db";

const TARGET = "20261127000000_wine_productions";
const root = path.join(process.cwd(), "prisma", "migrations");
const sql = (dir: string) => readFileSync(path.join(root, dir, "migration.sql"), "utf8");

let client: Client;
// Same naming as test-db.ts, so a run that dies here is swept by the next one.
const schema = newTestSchemaName();

before(async () => {
  const url = new URL(process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "");
  url.searchParams.delete("pgbouncer");
  url.searchParams.delete("schema");
  client = new Client({ connectionString: url.toString(), ssl: { ca: process.env.DATABASE_SSL_CA ?? SUPABASE_CA } });
  await client.connect();
  await client.query(`CREATE SCHEMA "${schema}"`);
  await client.query(`SET search_path TO "${schema}"`);
  const dirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  for (const dir of dirs.filter((d) => d < TARGET)) await client.query(sql(dir));
});
// Runs whether the tests passed or failed (and if `before` failed half-way).
after(async () => {
  if (!client) return;
  await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
  await client.end();
});

describe("wine_productions migration", () => {
  it("links existing wines to their barrels, moves tokens to barrels and loses nothing", async () => {
    const q = (text: string, values: unknown[] = []) => client.query(text, values);
    // Legacy data: two customers; barrel B1 holds a wine with history; project P2 has TWO barrels;
    // project P3 has no barrel at all.
    await q(`INSERT INTO "Customer" (id, name, email) VALUES ('c1','Uno','u@t'),('c2','Dos','d@t')`);
    await q(`INSERT INTO "WineProject" (id, "customerId", name, variety, vintage, "startDate", "publicToken", notes)
             VALUES ('p1','c1','Vino 1','Malbec',2025,'2025-02-01','tok-p1-aaaaaaaa','interna'),
                    ('p2','c2','Vino 2','Syrah',2024,'2024-03-01','tok-p2-bbbbbbbb',NULL),
                    ('p3','c2','Sin barrica','Bonarda',NULL,NULL,'tok-p3-cccccccc',NULL)`);
    await q(`INSERT INTO "Barrel" (id, "projectId", number, "pinHash", "createdAt")
             VALUES ('b1','p1','CS-001','hash', '2025-01-01'),
                    ('b2a','p2','CS-002', NULL, '2024-01-01'),
                    ('b2b','p2','CS-003', NULL, '2024-06-01')`);
    await q(`INSERT INTO "OperationType" (id, name) VALUES ('t1','Trasiego')`);
    await q(`INSERT INTO "Operation" (id, "projectId", "barrelId", "operationTypeId", date) VALUES ('o1','p1','b1','t1','2025-05-01')`);
    await q(`INSERT INTO "LabControl" (id, "operationId", ph) VALUES ('l1','o1',3.5)`);
    await q(`INSERT INTO "MediaItem" (id, "projectId", url, type, "customerVisible") VALUES ('m1','p1','/uploads/a.jpg','photo',true)`);
    await q(`INSERT INTO "BottlingRecord" (id, "projectId", "bottlingDate", "bottleCount") VALUES ('bt1','p2','2025-04-01',280)`);

    const counts = async () =>
      (
        await q(`SELECT (SELECT count(*) FROM "WineProject") w, (SELECT count(*) FROM "Barrel") b, (SELECT count(*) FROM "Operation") o,
                        (SELECT count(*) FROM "LabControl") l, (SELECT count(*) FROM "MediaItem") m, (SELECT count(*) FROM "BottlingRecord") bt`)
      ).rows[0];
    const projectsBefore = (await q(`SELECT id, name, variety, vintage, "startDate", "publicToken", notes FROM "WineProject" ORDER BY id`)).rows;
    const before = await counts();

    await q(sql(TARGET));

    assert.deepEqual(await counts(), before, "no row created or deleted");
    assert.deepEqual(
      (await q(`SELECT id, name, variety, vintage, "startDate", "publicToken", notes FROM "WineProject" ORDER BY id`)).rows,
      projectsBefore,
      "existing wine data unchanged"
    );
    const wines = Object.fromEntries((await q(`SELECT id, "barrelId", "agingEndDate", "closingNote" FROM "WineProject"`)).rows.map((r) => [r.id, r]));
    assert.equal(wines.p1.barrelId, "b1");
    assert.equal(wines.p2.barrelId, "b2a", "a multi-barrel project links to its first barrel");
    assert.equal(wines.p3.barrelId, null, "no barrel is invented");
    assert.equal(wines.p1.agingEndDate, null, "no aging end date is invented");

    const barrels = Object.fromEntries((await q(`SELECT id, "projectId", "publicToken", "pinHash" FROM "Barrel"`)).rows.map((r) => [r.id, r]));
    assert.equal(barrels.b1.publicToken, "tok-p1-aaaaaaaa", "printed NFC/QR links keep working");
    assert.equal(barrels.b2a.publicToken, "tok-p2-bbbbbbbb");
    assert.ok(barrels.b2b.publicToken && barrels.b2b.publicToken !== "tok-p2-bbbbbbbb");
    assert.equal(barrels.b1.projectId, "p1", "current wine unchanged");
    assert.equal(barrels.b1.pinHash, "hash");

    // Repeating the migration changes nothing and duplicates nothing.
    const snapshot = async () => ({
      w: (await q(`SELECT * FROM "WineProject" ORDER BY id`)).rows,
      b: (await q(`SELECT * FROM "Barrel" ORDER BY id`)).rows,
    });
    const once = await snapshot();
    await q(sql(TARGET));
    assert.deepEqual(await snapshot(), once);
    assert.deepEqual(await counts(), before);

    // Constraints: tokens are unique and required; barrelId must reference a real barrel.
    await assert.rejects(q(`UPDATE "Barrel" SET "publicToken" = 'tok-p1-aaaaaaaa' WHERE id = 'b2b'`), /unique|duplicate/i);
    await assert.rejects(q(`UPDATE "Barrel" SET "publicToken" = NULL WHERE id = 'b2b'`), /null/i);
    await assert.rejects(q(`UPDATE "WineProject" SET "barrelId" = 'nope' WHERE id = 'p3'`), /foreign key/i);
  });
});
