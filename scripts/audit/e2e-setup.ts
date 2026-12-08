// Audit 2026-12: builds the ISOLATED "audit_e2e" schema with synthetic data for browser / HTTP tests.
// Never touches `public`. Re-runnable (drops and recreates only that schema).
//
//   npx tsx scripts/audit/e2e-setup.ts            -> creates the schema, prints test tokens to the console
//   npx tsx scripts/audit/e2e-setup.ts --drop     -> removes the schema
//
// Every person, barrel, PIN and amount here is fictional. The test PIN is printed only to the local
// console and written to scripts/audit/.e2e-fixture.json (git-ignored).
import "dotenv/config";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { Client } from "pg";
import { SUPABASE_CA } from "../../src/lib/supabase-ca";

const SCHEMA = "audit_e2e";
const TEST_PIN = "482915";

async function admin() {
  const direct = process.env.DIRECT_URL;
  if (!direct) throw new Error("DIRECT_URL is required (.env).");
  const u = new URL(direct);
  u.searchParams.delete("schema");
  u.searchParams.delete("pgbouncer");
  const c = new Client({ connectionString: u.toString(), ssl: { ca: process.env.DATABASE_SSL_CA ?? SUPABASE_CA } });
  await c.connect();
  return { c, direct };
}

async function main() {
  const { c, direct } = await admin();
  await c.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
  if (process.argv.includes("--drop")) {
    await c.end();
    console.log(`Dropped ${SCHEMA}.`);
    return;
  }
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

  const { prisma } = await import("../../src/lib/prisma");
  const owners = await import("../../src/lib/owners/service");
  const fin = await import("../../src/lib/finance/service");
  const sys = { type: "system" as const, name: "audit-e2e" };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());

  // Barrel 1 (demo CS-024): SHARED by two fictional owners.
  const shared = await prisma.barrel.findFirstOrThrow({ where: { publicToken: "demo-cs024" } });
  const a = await owners.createOwner({ name: "Prueba Ana", email: "ana@example.test" }, sys);
  const b = await owners.createOwner({ name: "Prueba Beto", email: "beto@example.test" }, sys);
  await owners.assignOwner(a.id, shared.id, {}, sys);
  await owners.assignOwner(b.id, shared.id, {}, sys);

  // Barrel 2: a second customer, single owner.
  const cust = await prisma.customer.create({ data: { name: "Cliente Prueba Carla", email: "carla@example.test" } });
  const proj = await prisma.wineProject.create({
    data: { customerId: cust.id, name: "Cabernet de prueba", variety: "Cabernet Sauvignon", vintage: 2025, startDate: new Date("2025-06-01"), estimatedAgingMonths: 12, volumeLiters: 225, barrels: { create: { number: "AUD-002", publicToken: "audit-e2e-solo" } } },
    include: { barrels: true },
  });
  const solo = proj.barrels[0];
  await prisma.wineProject.update({ where: { id: proj.id }, data: { barrelId: solo.id } });
  const carla = await owners.createOwner({ name: "Prueba Carla", email: "carla@example.test" }, sys);
  await owners.assignOwner(carla.id, solo.id, {}, sys);

  // Same synthetic PIN on both barrels (proves a session on one never opens the other).
  for (const barrel of [shared, solo]) {
    const { token } = await owners.issueBarrelToken(barrel.id, "activation", sys);
    await owners.redeemToken(token, TEST_PIN, TEST_PIN);
  }

  // Finance: individual obligations on the shared barrel (must stay hidden from the shared PIN),
  // and a full single-owner account on barrel 2.
  const k = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  const line = (ownerId: string, barrelId: string, amount: number, label: string, due: string | null = null, currency = "USD") => ({
    conceptId: null, barrelId, productionId: null, qtyMilli: 1000, unitPriceMinor: amount, currency, discountMinor: 0, issueDate: today,
    shares: [{ ownerId, percent: 10000 }], installments: { count: 1, firstDueDate: due, intervalMonths: 1 }, estimated: false, label,
  });
  await fin.createCharges({ kind: "charge", key: k() }, [line(a.id, shared.id, 70000, "Mantenimiento Ana (privado)")], sys);
  await fin.createCharges({ kind: "charge", key: k() }, [line(b.id, shared.id, 45000, "Mantenimiento Beto (privado)")], sys);
  const [c1] = await fin.createCharges({ kind: "charge", key: k() }, [line(carla.id, solo.id, 120000, "Compra de barrica", "2020-03-10")], sys);
  await fin.createCharges({ kind: "charge", key: k() }, [line(carla.id, solo.id, 30000, "Mantenimiento 2027", "2099-01-10")], sys);
  const ob1 = await prisma.finObligation.findFirstOrThrow({ where: { chargeId: c1.id } });
  await fin.registerPayment({ ownerId: carla.id, date: today, amountMinor: 50000, currency: "USD", methodId: null, allocations: [{ obligationId: ob1.id, paymentAmountMinor: 50000 }], idempotencyKey: k() + k(), confirm: true }, sys);

  const fixture = { schema: SCHEMA, pin: TEST_PIN, sharedToken: shared.publicToken, soloToken: solo.publicToken, sharedBarrelId: shared.id, soloBarrelId: solo.id };
  writeFileSync(path.join(process.cwd(), "scripts", "audit", ".e2e-fixture.json"), JSON.stringify(fixture, null, 2));
  console.log(`audit_e2e ready: shared barrel ${shared.number}, solo barrel ${solo.number}. Fixture in scripts/audit/.e2e-fixture.json`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
