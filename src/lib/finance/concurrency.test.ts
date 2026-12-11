// Audit 2026-12: concurrency and invariant tests for the finance module.
// Run with: npm test   (own throwaway schema on the Supabase database; never touches `public`)
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createTestDatabase } from "@/lib/test-db";

process.env.SESSION_SECRET = "x".repeat(40);

type Svc = typeof import("./service");
type Q = typeof import("./queries");
let svc: Svc;
let q: Q;
let prisma: typeof import("@/lib/prisma")["prisma"];
let cleanup: () => Promise<void>;

const admin = { type: "staff" as const, id: "admin-1", name: "Dirección" };
const key = () => randomBytes(12).toString("hex");
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
let seq = 0;

before(async () => {
  cleanup = await createTestDatabase();
  process.env.DATABASE_POOL_MAX = "3"; // the Supabase session pooler allows 15 clients across ALL parallel test files
  svc = await import("./service");
  q = await import("./queries");
  prisma = (await import("@/lib/prisma")).prisma;
});
after(async () => {
  await prisma.$disconnect();
  await cleanup();
});

async function ownerWithBarrel(names = ["Ana"]) {
  seq++;
  const customer = await prisma.customer.create({ data: { name: `Cliente C${seq}`, email: `cc${seq}@test.local` } });
  const project = await prisma.wineProject.create({ data: { customerId: customer.id, name: `Vino C${seq}`, variety: "Malbec", barrels: { create: { number: `C-${seq}` } } }, include: { barrels: true } });
  const barrel = project.barrels[0];
  const owners = [];
  for (const n of names) {
    const o = await prisma.owner.create({ data: { name: `${n} C${seq}` } });
    await prisma.barrelOwnership.create({ data: { barrelId: barrel.id, ownerId: o.id } });
    owners.push(o);
  }
  return { barrel, owners, ownerId: owners[0].id };
}

async function charge(ownerId: string, barrelId: string, amount: number, label = "Concepto", currency = "USD") {
  const [ch] = await svc.createCharges(
    { kind: "charge", key: key() },
    [{ conceptId: null, barrelId, productionId: null, qtyMilli: 1000, unitPriceMinor: amount, currency, discountMinor: 0, issueDate: today(), shares: [{ ownerId, percent: 10000 }], installments: { count: 1, firstDueDate: null, intervalMonths: 1 }, estimated: false, label }],
    admin
  );
  const ob = await prisma.finObligation.findFirstOrThrow({ where: { chargeId: ch.id } });
  return { chargeId: ch.id, obligationId: ob.id };
}

const settle = (ps: Promise<unknown>[]) => Promise.allSettled(ps);

describe("finance concurrency (audit)", () => {
  it("FIN-01: credit already refunded cannot be allocated again (sequential)", async () => {
    const { barrel, ownerId } = await ownerWithBarrel();
    const p = await svc.registerPayment({ ownerId, date: today(), amountMinor: 10000, currency: "USD", methodId: null, allocations: [], idempotencyKey: key(), confirm: true }, admin);
    const { obligationId } = await charge(ownerId, barrel.id, 10000);
    await svc.registerRefund({ ownerId, date: today(), amountMinor: 6000, currency: "USD", methodId: null, reason: "Devolución", idempotencyKey: key() }, admin);
    await assert.rejects(svc.allocatePayment(p.id, [{ obligationId, paymentAmountMinor: 10000 }], admin), /supera el importe disponible/);
    await svc.allocatePayment(p.id, [{ obligationId, paymentAmountMinor: 4000 }], admin);
    assert.equal(await svc.creditOf(prisma, ownerId, "USD"), 0);
  });

  it("a refund racing with an allocation of the same credit never leaves negative credit", async () => {
    for (let round = 0; round < 6; round++) {
      const { barrel, ownerId } = await ownerWithBarrel();
      // 100.00 of credit (payment with no allocation), and an open 100.00 obligation.
      const p = await svc.registerPayment({ ownerId, date: today(), amountMinor: 10000, currency: "USD", methodId: null, allocations: [], idempotencyKey: key(), confirm: true }, admin);
      const { obligationId } = await charge(ownerId, barrel.id, 10000);
      await settle([
        svc.registerRefund({ ownerId, date: today(), amountMinor: 10000, currency: "USD", methodId: null, reason: "Devolución", idempotencyKey: key() }, admin),
        svc.allocatePayment(p.id, [{ obligationId, paymentAmountMinor: 10000 }], admin),
      ]);
      const credit = await svc.creditOf(prisma, ownerId, "USD");
      assert.ok(credit >= 0, `credit went negative (${credit}) in round ${round}`);
    }
  });

  it("cancelling a charge while a payment is being applied to it never leaves money on a cancelled obligation", async () => {
    for (let round = 0; round < 6; round++) {
      const { barrel, ownerId } = await ownerWithBarrel();
      const { chargeId, obligationId } = await charge(ownerId, barrel.id, 5000);
      await settle([
        svc.cancelCharge(chargeId, "Error de carga", admin),
        svc.registerPayment({ ownerId, date: today(), amountMinor: 5000, currency: "USD", methodId: null, allocations: [{ obligationId, paymentAmountMinor: 5000 }], idempotencyKey: key(), confirm: true }, admin),
      ]);
      const ob = await prisma.finObligation.findUniqueOrThrow({ where: { id: obligationId } });
      const live = await prisma.finAllocation.count({ where: { obligationId, reversedAt: null, payment: { status: "confirmed" } } });
      assert.ok(!(ob.status === "cancelled" && live > 0), `cancelled obligation kept ${live} active allocation(s) in round ${round}`);
    }
  });

  it("two simultaneous payments for the full balance never over-pay one obligation", async () => {
    const { barrel, ownerId } = await ownerWithBarrel();
    const { obligationId } = await charge(ownerId, barrel.id, 7000);
    const results = await settle([0, 1, 2].map(() => svc.registerPayment({ ownerId, date: today(), amountMinor: 7000, currency: "USD", methodId: null, allocations: [{ obligationId, paymentAmountMinor: 7000 }], idempotencyKey: key(), confirm: true }, admin)));
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const [row] = await q.loadObligations({ id: obligationId });
    assert.equal(row.paid, 7000);
    assert.equal(row.outstanding, 0);
  });

  it("the same payment submitted twice (same idempotency key, in parallel) is stored once", async () => {
    const { ownerId } = await ownerWithBarrel();
    const k = key();
    await settle([0, 1].map(() => svc.registerPayment({ ownerId, date: today(), amountMinor: 1234, currency: "USD", methodId: null, allocations: [], idempotencyKey: k, confirm: true }, admin)));
    assert.equal(await prisma.finPayment.count({ where: { ownerId } }), 1);
  });
});

describe("finance invariants, independently computed (audit)", () => {
  it("scenario ledger: partial, multi-allocation, credit, cancel, reversal, overdue and currencies separated", async () => {
    const { barrel, ownerId } = await ownerWithBarrel(["Inv"]);
    const a = await charge(ownerId, barrel.id, 30000, "Mantenimiento"); // USD 300
    const b = await charge(ownerId, barrel.id, 12000, "Botellas"); // USD 120
    const c = await charge(ownerId, barrel.id, 5000, "Anulable"); // USD 50 -> cancelled
    const d = await charge(ownerId, barrel.id, 9000000, "Servicio ARS", "ARS"); // ARS 90,000
    await svc.setDueDate(b.obligationId, "2020-01-31", "vencido de prueba", admin);
    await svc.cancelCharge(c.chargeId, "No corresponde", admin);

    // Payment 1: USD 100 partial on A.
    await svc.registerPayment({ ownerId, date: today(), amountMinor: 10000, currency: "USD", methodId: null, allocations: [{ obligationId: a.obligationId, paymentAmountMinor: 10000 }], idempotencyKey: key(), confirm: true }, admin);
    // Payment 2: USD 250 → 200 to A (settles it), 30 to B, 20 left as credit.
    await svc.registerPayment({ ownerId, date: today(), amountMinor: 25000, currency: "USD", methodId: null, allocations: [{ obligationId: a.obligationId, paymentAmountMinor: 20000 }, { obligationId: b.obligationId, paymentAmountMinor: 3000 }], idempotencyKey: key(), confirm: true }, admin);
    // Payment 3: USD 40 to B, then reversed (bounced).
    const p3 = await svc.registerPayment({ ownerId, date: today(), amountMinor: 4000, currency: "USD", methodId: null, allocations: [{ obligationId: b.obligationId, paymentAmountMinor: 4000 }], idempotencyKey: key(), confirm: true }, admin);
    await svc.reversePayment(p3.id, "Rebotó", admin);
    // Payment 4: reported, never confirmed — must not count.
    await svc.registerPayment({ ownerId, date: today(), amountMinor: 9000, currency: "USD", methodId: null, allocations: [], idempotencyKey: key(), confirm: false }, admin);
    // Payment 5: ARS 40,000 on D.
    await svc.registerPayment({ ownerId, date: today(), amountMinor: 4000000, currency: "ARS", methodId: null, allocations: [{ obligationId: d.obligationId, paymentAmountMinor: 4000000 }], idempotencyKey: key(), confirm: true }, admin);

    // Expected values, worked out by hand from the business rules:
    //  USD charged (live) = 300 + 120 = 420 ; paid = 300 + 30 = 330 ; outstanding = 90 (all of it B, overdue)
    //  USD credit = 250 - 230 = 20 (payment 3 reversed, payment 4 pending: neither counts)
    //  ARS charged 90,000 ; paid 40,000 ; outstanding 50,000 ; nothing added across currencies.
    const rows = await q.loadObligations({ ownerId });
    const byId = new Map(rows.map((r) => [r.id, r]));
    assert.equal(byId.get(a.obligationId)?.state, "paid");
    assert.equal(byId.get(b.obligationId)?.state, "overdue");
    assert.equal(byId.get(b.obligationId)?.outstanding, 9000);
    assert.equal(byId.get(c.obligationId)?.state, "cancelled");
    assert.equal(byId.get(c.obligationId)?.outstanding, 0);
    const totals = q.totalsOf(rows);
    const usd = totals.find((t) => t.currency === "USD")!;
    const ars = totals.find((t) => t.currency === "ARS")!;
    assert.equal(usd.outstanding, 9000);
    assert.equal(usd.charged, 42000);
    assert.equal(usd.paid, 33000);
    assert.equal(usd.overdue, 9000);
    assert.equal(ars.outstanding, 5000000);
    assert.equal(ars.paid, 4000000);
    assert.equal(await svc.creditOf(prisma, ownerId, "USD"), 2000);
    assert.equal(await svc.creditOf(prisma, ownerId, "ARS"), 0);
  });
});

describe("transaction time limit (FIN-03)", () => {
  // A payment request failed with a misleading foreign-key error when its transaction passed Prisma's
  // 5 s default on a slow / cold connection. Transactions now get 20 s by default.
  it("a transaction slower than the old 5 s limit still commits", async () => {
    const before = await prisma.finPaymentMethod.count();
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe("SELECT pg_sleep(6)");
      await tx.finPaymentMethod.create({ data: { name: `Lento ${key()}` } });
    });
    assert.equal(await prisma.finPaymentMethod.count(), before + 1);
  });
});
