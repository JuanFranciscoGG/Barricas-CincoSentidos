// Temporary: builds the throwaway "preview_fin" schema so the finance admin can be tried locally.
// Never touches `public`. Delete this file (and drop the schema) when done.
import "dotenv/config";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { Client } from "pg";
import { SUPABASE_CA } from "./src/lib/supabase-ca";

const SCHEMA = "preview_fin";

async function main() {
  const direct = process.env.DIRECT_URL!;
  const u = new URL(direct);
  u.searchParams.delete("schema");
  u.searchParams.delete("pgbouncer");
  const c = new Client({ connectionString: u.toString(), ssl: { ca: process.env.DATABASE_SSL_CA ?? SUPABASE_CA } });
  await c.connect();
  await c.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  await c.query(`CREATE SCHEMA "${SCHEMA}"`);
  await c.query(`SET search_path TO "${SCHEMA}"`);
  const root = path.join(process.cwd(), "prisma", "migrations");
  for (const dir of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    await c.query(readFileSync(path.join(root, dir, "migration.sql"), "utf8"));
  }
  await c.end();

  const env = { ...process.env, DATABASE_URL: direct, DATABASE_SCHEMA: SCHEMA, DATABASE_POOL_MAX: "2", SEED_DEMO: "1" };
  Object.assign(process.env, env);
  execSync("npx tsx prisma/seed.ts", { env, stdio: "inherit" });

  // Fictional test owners, only inside this throwaway schema.
  const { prisma } = await import("./src/lib/prisma");
  const svc = await import("./src/lib/owners/service");
  const actor = { type: "system" as const, name: "preview" };
  const barrel = await prisma.barrel.findFirstOrThrow({ orderBy: { number: "asc" } });
  const a = await svc.createOwner({ name: "Cliente Prueba A", email: "a@example.test" }, actor);
  const b = await svc.createOwner({ name: "Cliente Prueba B", email: "b@example.test" }, actor);
  await svc.assignOwner(a.id, barrel.id, {}, actor);
  await svc.assignOwner(b.id, barrel.id, {}, actor);
  console.log(`Preview ready: barrel ${barrel.number} shared by two test owners.`);
  await prisma.$disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
