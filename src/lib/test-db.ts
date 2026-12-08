// Test helper: gives each test file its own throwaway PostgreSQL schema inside the database named by
// DIRECT_URL (Supabase), applies the real migration SQL to it, and drops it afterwards. Never touches
// the `public` schema, so it is safe to run against the same project as the app.
//
// Self-cleaning (audit 2026-12, OPS-02): schemas are named `test_<unix seconds>_<8 hex>`, so
//  - a failure while building the schema drops it right away;
//  - Ctrl+C / SIGTERM drops the schemas this process created before exiting;
//  - every new test run first drops, one by one by exact name, test schemas older than
//    STALE_AFTER_MS that an earlier run could not clean up (a crash or a hard kill).
// Only names that match TEST_SCHEMA exactly are ever dropped.
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { SUPABASE_CA } from "./supabase-ca";

export const TEST_SCHEMA = /^test_(\d{10})_[0-9a-f]{8}$/;
/** Long enough that a run still in progress (≈3 min) is never touched. */
export const STALE_AFTER_MS = 2 * 60 * 60 * 1000;

export function newTestSchemaName(now = Date.now()) {
  return `test_${Math.floor(now / 1000)}_${randomBytes(4).toString("hex")}`;
}

/** True only for a test schema whose embedded creation time is older than maxAgeMs. */
export function isStaleTestSchema(name: string, now = Date.now(), maxAgeMs = STALE_AFTER_MS) {
  const m = TEST_SCHEMA.exec(name);
  return !!m && now - Number(m[1]) * 1000 > maxAgeMs;
}

function admin(url: string) {
  const u = new URL(url);
  u.searchParams.delete("schema");
  u.searchParams.delete("pgbouncer");
  return new Client({ connectionString: u.toString(), ssl: { ca: process.env.DATABASE_SSL_CA ?? SUPABASE_CA } });
}

function directUrl() {
  const direct = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!direct) throw new Error("Tests need DIRECT_URL (or DATABASE_URL) in .env — see .env.example.");
  return direct;
}

async function dropSchema(client: Client, schema: string) {
  if (!TEST_SCHEMA.test(schema)) throw new Error(`Refusing to drop non-test schema ${schema}`);
  await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
}

/** Drops leftover test schemas older than maxAgeMs, one at a time by exact name. Returns their names. */
export async function sweepStaleTestSchemas(maxAgeMs = STALE_AFTER_MS, client?: Client): Promise<string[]> {
  const c = client ?? admin(directUrl());
  if (!client) await c.connect();
  try {
    const { rows } = await c.query<{ nspname: string }>(`SELECT nspname FROM pg_namespace WHERE nspname LIKE 'test\_%'`);
    const stale = rows.map((r) => r.nspname).filter((n) => isStaleTestSchema(n, Date.now(), maxAgeMs));
    for (const s of stale) await dropSchema(c, s).catch(() => {}); // another run may be dropping it too
    return stale;
  } finally {
    if (!client) await c.end();
  }
}

// Schemas created by this process and not yet dropped — cleaned up on Ctrl+C / SIGTERM.
const live = new Set<string>();
let signalHooked = false;
function hookSignals(direct: string) {
  if (signalHooked) return;
  signalHooked = true;
  const onSignal = (sig: NodeJS.Signals) => {
    const pending = [...live];
    const done = () => process.exit(sig === "SIGINT" ? 130 : 143);
    if (!pending.length) return done();
    const c = admin(direct);
    const timer = setTimeout(done, 10_000); // never hang on exit; the next run's sweep finishes the job
    c.connect()
      .then(async () => {
        for (const s of pending) await dropSchema(c, s).catch(() => {});
      })
      .catch(() => {})
      .finally(() => c.end().catch(() => {}).finally(() => (clearTimeout(timer), done())));
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
}

/** Creates the schema, migrates it, points the app's Prisma client at it, and returns the cleanup. */
export async function createTestDatabase(): Promise<() => Promise<void>> {
  const direct = directUrl();
  const schema = newTestSchemaName();

  const client = admin(direct);
  await client.connect();
  try {
    await sweepStaleTestSchemas(STALE_AFTER_MS, client);
    live.add(schema);
    hookSignals(direct);
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    // Applied directly (not through `prisma migrate deploy`, which takes a database-wide lock and
    // would make parallel test files wait on each other).
    const root = path.join(process.cwd(), "prisma", "migrations");
    for (const dir of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
      await client.query(readFileSync(path.join(root, dir, "migration.sql"), "utf8"));
    }
  } catch (e) {
    // A failure while building the schema drops it here (the cleanup is only handed out on success).
    await client.query("RESET search_path").catch(() => {});
    await dropSchema(client, schema).catch(() => {});
    live.delete(schema);
    throw e;
  } finally {
    await client.end();
  }
  // Session-mode connection: each client keeps its own backend, so the per-connection search_path is safe.
  process.env.DATABASE_URL = direct;
  process.env.DATABASE_POOL_MAX = "2";
  process.env.DATABASE_SCHEMA = schema;

  return async () => {
    const c = admin(direct);
    await c.connect();
    try {
      await dropSchema(c, schema);
      live.delete(schema);
    } finally {
      await c.end();
    }
  };
}
