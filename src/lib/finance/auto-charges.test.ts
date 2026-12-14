// Run with: npm test   (own throwaway schema on the Supabase database; never touches `public`)
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "@/lib/test-db";

process.env.SESSION_SECRET = "x".repeat(40);

type Auto = typeof import("./auto-charges");
let auto: Auto;
let svc: typeof import("./service");
let prisma: typeof import("@/lib/prisma")["prisma"];
let cleanup: () => Promise<void>;

const admin = { type: "staff" as const, id: "admin-1", name: "Dirección" };
let seq = 0;

before(async () => {
  cleanup = await createTestDatabase();
  auto = await import("./auto-charges");
  svc = await import("./service");
  prisma = (await import("@/lib/prisma")).prisma;
  const { seedFinanceCatalog } = await import("../../../prisma/finance-catalog");
  await seedFinanceCatalog(prisma);
});
after(async () => {
  await prisma.$disconnect();
  await cleanup();
});

const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
const plusMonths = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, d)).toISOString().slice(0, 10);
};

async function barrel(ownerCount: number, start = new Date(`${todayIso()}T00:00:00Z`)) {
  seq++;
  const customer = await prisma.customer.create({ data: { name: `Cliente ${seq}`, email: `a${seq}@test.local` } });
  const project = await prisma.wineProject.create({
    data: { customerId: customer.id, name: `Vino ${seq}`, variety: "Malbec", volumeLiters: 225, startDate: start, estimatedAgingMonths: 12, barrels: { create: { number: `A-${seq}` } } },
    include: { barrels: true },
  });
  const b = project.barrels[0];
  await prisma.wineProject.update({ where: { id: project.id }, data: { barrelId: b.id } });
  const owners = [];
  for (let i = 0; i < ownerCount; i++) {
    const o = await prisma.owner.create({ data: { name: `Cliente ${seq}-${i}` } });
    await prisma.barrelOwnership.create({ data: { barrelId: b.id, ownerId: o.id } });
    owners.push(o);
  }
  return { barrel: b, production: project, owners, customerId: customer.id };
}

async function newWine(barrelId: string, customerId: string, start: Date) {
  return prisma.wineProject.create({ data: { customerId, barrelId, name: "Otro", variety: "Malbec", startDate: start } });
}

describe("automatic charges", () => {
  it("maps each wine of a barrel to its year's template", () => {
    assert.deepEqual([1, 2, 3, 4, 5].map(auto.slotForWine), ["1", "2", "2", "4", null]);
  });

  it("applies «Año 1» to a new barrel: barrel and wine owed now, the rest estimated with dates", async () => {
    const { barrel: b, production, owners } = await barrel(1);
    const r = await auto.applyAutoCharges(production.id, admin);
    assert.equal(r.status, "applied", JSON.stringify(r));
    const charges = await prisma.finCharge.findMany({ where: { barrelId: b.id }, include: { obligations: { orderBy: { installmentNo: "asc" } } } });
    const byKey = Object.fromEntries(charges.map((c) => [c.conceptKey, c]));
    assert.ok(byKey.barrel_purchase && byKey.wine_liter && byKey.maintenance && byKey.bottle);
    assert.equal(byKey.wax_seal, undefined, "optional items stay out");
    assert.ok(byKey.barrel_purchase.obligations.every((o: { status: string; ownerId: string }) => o.status === "confirmed" && o.ownerId === owners[0].id));
    const t = todayIso();
    assert.equal(byKey.barrel_purchase.obligations[0].dueDate?.toISOString().slice(0, 10), t);
    const m = byKey.maintenance.obligations;
    assert.equal(m.length, 12);
    assert.ok(m.every((o: { status: string }) => o.status === "scheduled"));
    assert.equal(m[0].dueDate?.toISOString().slice(0, 10), t);
    assert.equal(m[1].dueDate?.toISOString().slice(0, 10), plusMonths(t, 1));
    assert.equal(byKey.maintenance.periodStart?.toISOString().slice(0, 10), `${t.slice(0, 7)}-01`);
    assert.equal(byKey.bottle.obligations[0].status, "scheduled");
    assert.equal(byKey.bottle.obligations[0].dueDate?.toISOString().slice(0, 10), plusMonths(t, 12));
  });

  it("confirms this month's maintenance installment on its own, but not future ones or bottling", async () => {
    const { barrel: b, production } = await barrel(1);
    await auto.applyAutoCharges(production.id, admin);
    const q = await import("./queries");
    await q.loadObligations({ charge: { barrelId: b.id } });
    const m = await prisma.finObligation.findMany({ where: { charge: { barrelId: b.id, conceptKey: "maintenance" } }, orderBy: { installmentNo: "asc" } });
    assert.equal(m[0].status, "confirmed");
    assert.ok(m.slice(1).every((o: { status: string }) => o.status === "scheduled"));
    const bottle = await prisma.finObligation.findFirstOrThrow({ where: { charge: { barrelId: b.id, conceptKey: "bottle" } } });
    assert.equal(bottle.status, "scheduled");
    assert.equal(await svc.confirmDuePeriodicObligations(), 0, "idempotent");
    assert.ok(await prisma.auditLog.findFirst({ where: { action: "finance.obligation_auto_confirmed" } }));
  });

  it("uses the owner's special price when there is one", async () => {
    const { barrel: b, production, owners } = await barrel(1);
    const concept = await prisma.finConcept.findUniqueOrThrow({ where: { key: "barrel_purchase" } });
    await svc.setOwnerPricing(owners[0].id, { generalBp: null, items: [{ conceptId: concept.id, kind: "price", currency: "USD", unitPriceMinor: 12345 }] }, admin);
    await auto.applyAutoCharges(production.id, admin);
    const c = await prisma.finCharge.findFirstOrThrow({ where: { barrelId: b.id, conceptKey: "barrel_purchase" } });
    assert.equal(Number(c.unitPriceMinor), 12345);
    assert.equal(c.priceSource, "owner");
  });

  it("is idempotent per wine and skips without owner or with an undefined split", async () => {
    const one = await barrel(1);
    await auto.applyAutoCharges(one.production.id, admin);
    const again = await auto.applyAutoCharges(one.production.id, admin);
    assert.equal(again.status, "skipped");
    const none = await barrel(0);
    assert.match((await auto.applyAutoCharges(none.production.id, admin) as { reason: string }).reason, /no tiene cliente/);
    const two = await barrel(2);
    assert.match((await auto.applyAutoCharges(two.production.id, admin) as { reason: string }).reason, /reparto/);
  });

  it("applies «Años 2 y 3» to the second wine, without charging the barrel again", async () => {
    const t = todayIso();
    const { barrel: b, production, customerId } = await barrel(1, new Date(`${plusMonths(t, -12)}T00:00:00Z`));
    await auto.applyAutoCharges(production.id, admin);
    const second = await newWine(b.id, customerId, new Date(`${t}T00:00:00Z`));
    const r = await auto.applyAutoCharges(second.id, admin);
    assert.equal(r.status, "applied", JSON.stringify(r));
    const mine = await prisma.finCharge.findMany({ where: { productionId: second.id } });
    assert.ok(mine.some((c) => c.conceptKey === "wine_liter"));
    const barrelCharges = await prisma.finCharge.count({ where: { barrelId: b.id, conceptKey: "barrel_purchase" } });
    assert.equal(barrelCharges, 1);
  });
});
