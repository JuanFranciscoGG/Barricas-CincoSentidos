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
const C: Record<string, string> = {};
let seq = 0;

before(async () => {
  cleanup = await createTestDatabase();
  svc = await import("./service");
  q = await import("./queries");
  prisma = (await import("@/lib/prisma")).prisma;
  const { seedFinanceCatalog } = await import("../../../prisma/finance-catalog");
  await seedFinanceCatalog(prisma);
  for (const c of await prisma.finConcept.findMany()) C[c.key] = c.id;
});
after(async () => {
  await prisma.$disconnect();
  await cleanup();
});

async function barrelWith(ownerNames: string[]) {
  seq++;
  const customer = await prisma.customer.create({ data: { name: `Cliente ${seq}`, email: `c${seq}@test.local` } });
  const project = await prisma.wineProject.create({ data: { customerId: customer.id, name: `Vino ${seq}`, variety: "Malbec", volumeLiters: 225, barrels: { create: { number: `F-${seq}` } } }, include: { barrels: true } });
  const barrel = project.barrels[0];
  await prisma.wineProject.update({ where: { id: project.id }, data: { barrelId: barrel.id } });
  const owners = [];
  for (const name of ownerNames) {
    const o = await prisma.owner.create({ data: { name: `${name} ${seq}` } });
    await prisma.barrelOwnership.create({ data: { barrelId: barrel.id, ownerId: o.id } });
    owners.push(o);
  }
  return { barrel, production: project, owners };
}

function line(over: Partial<import("./service").ChargeInput> & { ownerId: string }): import("./service").ChargeInput {
  const { ownerId, ...rest } = over;
  return {
    conceptId: null,
    barrelId: null,
    productionId: null,
    qtyMilli: 1000,
    unitPriceMinor: 10000,
    currency: "USD",
    discountMinor: 0,
    issueDate: today(),
    shares: [{ ownerId, percent: 10000 }],
    installments: { count: 1, firstDueDate: null, intervalMonths: 1 },
    estimated: false,
    label: "Concepto",
    ...rest,
  };
}

async function account(ownerId: string) {
  const rows = await q.loadObligations({ ownerId });
  return { rows, totals: q.totalsOf(rows) };
}

describe("charges and pricing", () => {
  it("creates a charge with the default catalog price and records the snapshot", async () => {
    const { barrel, owners } = await barrelWith(["Ana"]);
    const price = await svc.suggestPrice(C.maintenance, { ownerId: owners[0].id, barrelId: barrel.id, date: today() });
    assert.equal(price?.unitPriceMinor, 6000);
    assert.equal(price?.source, "catalog");
    const [ch] = await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, conceptId: C.maintenance, barrelId: barrel.id, qtyMilli: 12000, unitPriceMinor: 6000, periodStart: "2027-01-01", periodEnd: "2027-12-31", label: null })], admin);
    assert.equal(ch.totalMinor, 72000);
    const row = await prisma.finCharge.findUniqueOrThrow({ where: { id: ch.id } });
    assert.equal(row.priceSource, "catalog");
    assert.equal(row.priceVersion, 1);
    assert.equal(Number(row.catalogUnitPriceMinor), 6000);
  });

  it("an individual override never changes the catalog, and is recorded as manual", async () => {
    const { barrel, owners } = await barrelWith(["Bruno"]);
    const [ch] = await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, conceptId: C.barrel_purchase, barrelId: barrel.id, unitPriceMinor: 150000, label: null })], admin);
    const row = await prisma.finCharge.findUniqueOrThrow({ where: { id: ch.id } });
    assert.equal(row.priceSource, "manual");
    const catalog = await svc.suggestPrice(C.barrel_purchase, { date: today() });
    assert.equal(catalog?.unitPriceMinor, 190736);
  });

  it("changing the catalog price does not modify existing charges", async () => {
    const { barrel, owners } = await barrelWith(["Carla"]);
    const [ch] = await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, conceptId: C.wine_liter, barrelId: barrel.id, qtyMilli: 225000, unitPriceMinor: 250, label: null, productionId: (await prisma.barrel.findUniqueOrThrow({ where: { id: barrel.id } })).projectId })], admin);
    await svc.addPriceVersion(C.wine_liter, { currency: "USD", unitPriceMinor: 300, effectiveFrom: today() }, admin);
    assert.equal((await svc.suggestPrice(C.wine_liter, { date: today() }))?.unitPriceMinor, 300);
    const { rows } = await account(owners[0].id);
    assert.equal(rows.find((r) => r.chargeId === ch.id)?.final, 56250);
  });

  it("customer agreements take precedence and production beats barrel", async () => {
    const { barrel, production, owners } = await barrelWith(["Dario"]);
    await svc.setAgreement({ conceptId: C.bottle, scope: "owner", targetId: owners[0].id, currency: "USD", unitPriceMinor: 100 }, admin);
    await svc.setAgreement({ conceptId: C.bottle, scope: "production", targetId: production.id, currency: "USD", unitPriceMinor: 90 }, admin);
    const p = await svc.suggestPrice(C.bottle, { ownerId: owners[0].id, barrelId: barrel.id, productionId: production.id, date: today() });
    assert.deepEqual([p?.source, p?.unitPriceMinor], ["production", 90]);
  });

  it("customer special prices: general discount, per-concept price and discount, saved together", async () => {
    const { barrel, owners } = await barrelWith(["Elsa", "Fede"]);
    const [elsa, fede] = owners;
    await svc.setOwnerPricing(elsa.id, { generalBp: 1000, items: [{ conceptId: C.barrel_purchase, kind: "price", currency: "USD", unitPriceMinor: 150000 }, { conceptId: C.wine_liter, kind: "discount", discountBp: 5000 }] }, admin);
    const m = await svc.suggestPrice(C.maintenance, { ownerId: elsa.id, barrelId: barrel.id, date: today() });
    assert.deepEqual([m?.source, m?.unitPriceMinor, m?.discountBp], ["owner_discount", 5400, 1000]); // 60,00 − 10 %
    assert.equal((await svc.suggestPrice(C.barrel_purchase, { ownerId: elsa.id, date: today() }))?.unitPriceMinor, 150000);
    const wine = await svc.suggestPrice(C.wine_liter, { ownerId: elsa.id, date: today() });
    assert.equal(wine?.unitPriceMinor, Math.round((wine!.catalog!.unitPriceMinor * 5000) / 10000)); // concept discount beats the general one
    // Other customers keep the general price.
    assert.equal((await svc.suggestPrice(C.maintenance, { ownerId: fede.id, date: today() }))?.source, "catalog");

    // A charge at the suggested discounted price records the discount source (not "manual").
    const [ch] = await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: elsa.id, conceptId: C.maintenance, barrelId: barrel.id, qtyMilli: 12000, unitPriceMinor: 5400, periodStart: "2027-01-01", periodEnd: "2027-12-31", label: null })], admin);
    const row = await prisma.finCharge.findUniqueOrThrow({ where: { id: ch.id } });
    assert.equal(row.priceSource, "owner_discount");
    assert.equal(Number(row.catalogUnitPriceMinor), 6000);

    // Saving again: unchanged rules are kept, removed ones end, the general discount can be cleared.
    const before = await prisma.finPriceAgreement.findMany({ where: { ownerId: elsa.id, endedAt: null } });
    const r = await svc.setOwnerPricing(elsa.id, { generalBp: null, items: [{ conceptId: C.barrel_purchase, kind: "price", currency: "USD", unitPriceMinor: 150000 }] }, admin);
    assert.deepEqual(r, { ended: 2, created: 0 });
    const after = await prisma.finPriceAgreement.findMany({ where: { ownerId: elsa.id, endedAt: null } });
    assert.equal(after.length, 1);
    assert.equal(after[0].id, before.find((b) => b.conceptId === C.barrel_purchase)!.id);
    assert.equal((await svc.suggestPrice(C.maintenance, { ownerId: elsa.id, date: today() }))?.source, "catalog");
    await assert.rejects(svc.setOwnerPricing(elsa.id, { generalBp: 0, items: [] }, admin), /descuento/);
  });

  it("saves several general prices in one transaction", async () => {
    const n = await svc.setCatalogPrices([{ conceptId: C.cork, currency: "USD", unitPriceMinor: 55 }, { conceptId: C.labeling, currency: "USD", unitPriceMinor: 45 }], today(), "test", admin);
    assert.equal(n, 2);
    assert.equal((await svc.suggestPrice(C.cork, { date: today() }))?.unitPriceMinor, 55);
    // One invalid row → nothing is saved.
    await assert.rejects(svc.setCatalogPrices([{ conceptId: C.cork, currency: "USD", unitPriceMinor: 60 }, { conceptId: C.labeling, currency: "XX", unitPriceMinor: 1 }], today(), null, admin));
    assert.equal((await svc.suggestPrice(C.cork, { date: today() }))?.unitPriceMinor, 55);
  });
});

describe("duplicate protection", () => {
  it("prevents duplicate recurring and production charges, also on repeated submissions", async () => {
    const { barrel, production, owners } = await barrelWith(["Eva"]);
    const maint = (k: string) => svc.createCharges({ kind: "charge", key: k }, [line({ ownerId: owners[0].id, conceptId: C.maintenance, barrelId: barrel.id, qtyMilli: 12000, unitPriceMinor: 6000, periodStart: "2027-01-01", periodEnd: "2027-12-31", label: null })], admin);
    const k = key();
    await maint(k);
    await assert.rejects(maint(k), /ya se registró/); // same submission twice
    await assert.rejects(maint(key()), /ya está cobrado|ya fue generado/); // a different submission, same period
    const partial = svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, conceptId: C.maintenance, barrelId: barrel.id, qtyMilli: 1000, unitPriceMinor: 6000, periodStart: "2027-06-01", periodEnd: "2027-06-30", label: null })], admin);
    await assert.rejects(partial, /superpone/);
    // Next year is fine.
    await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, conceptId: C.maintenance, barrelId: barrel.id, qtyMilli: 12000, unitPriceMinor: 6000, periodStart: "2028-01-01", periodEnd: "2028-12-31", label: null })], admin);
    // Bottles once per production.
    const bottles = () => svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, conceptId: C.bottle, barrelId: barrel.id, productionId: production.id, qtyMilli: 300000, unitPriceMinor: 110, label: null })], admin);
    await bottles();
    await assert.rejects(bottles(), /ya fue generado/);
  });

  it("a batch is all-or-nothing", async () => {
    const { barrel, owners } = await barrelWith(["Fede"]);
    const good = line({ ownerId: owners[0].id, conceptId: C.maintenance, barrelId: barrel.id, qtyMilli: 12000, unitPriceMinor: 6000, periodStart: "2029-01-01", periodEnd: "2029-12-31", label: null });
    await assert.rejects(svc.createCharges({ kind: "batch", key: key() }, [good, { ...good }], admin));
    assert.equal(await prisma.finCharge.count({ where: { barrelId: barrel.id } }), 0);
  });

  it("starting a new production does not duplicate the barrel purchase", async () => {
    const { barrel, owners } = await barrelWith(["Gabi"]);
    await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, conceptId: C.barrel_purchase, barrelId: barrel.id, unitPriceMinor: 190736, label: null })], admin);
    const second = await prisma.wineProject.create({ data: { customerId: (await prisma.wineProject.findFirstOrThrow({ where: { barrelId: barrel.id } })).customerId, name: "Segundo", variety: "Malbec", barrelId: barrel.id } });
    await prisma.barrel.update({ where: { id: barrel.id }, data: { projectId: second.id } });
    await assert.rejects(
      svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, conceptId: C.barrel_purchase, barrelId: barrel.id, productionId: second.id, unitPriceMinor: 190736, label: null })], admin),
      /ya fue generado/
    );
    // History intact; the new wine gets its own wine charge.
    await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, conceptId: C.wine_liter, barrelId: barrel.id, productionId: second.id, qtyMilli: 225000, unitPriceMinor: 250, label: null })], admin);
    const { rows } = await account(owners[0].id);
    assert.equal(rows.length, 2);
  });
});

describe("payments", () => {
  async function owing(amounts: number[], currency = "USD") {
    const { barrel, owners } = await barrelWith(["Pago"]);
    const ids: string[] = [];
    for (const [i, a] of amounts.entries()) {
      const [ch] = await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, barrelId: barrel.id, unitPriceMinor: a, currency, label: `Extra ${i}`, installments: { count: 1, firstDueDate: `2027-0${i + 1}-10`, intervalMonths: 1 } })], admin);
      ids.push((await prisma.finObligation.findFirstOrThrow({ where: { chargeId: ch.id } })).id);
    }
    return { ownerId: owners[0].id, barrelId: barrel.id, ids };
  }
  const pay = (ownerId: string, amountMinor: number, allocations: { obligationId: string; paymentAmountMinor: number; fx?: { rate: string; date: string; source: string } }[], currency = "USD", confirm = true) =>
    svc.registerPayment({ ownerId, date: today(), amountMinor, currency, methodId: null, allocations, idempotencyKey: key(), confirm }, admin);

  it("full, partial, multi-obligation and multiple payments", async () => {
    const { ownerId, ids } = await owing([10000, 5000]);
    await pay(ownerId, 4000, [{ obligationId: ids[0], paymentAmountMinor: 4000 }]);
    let { rows } = await account(ownerId);
    assert.equal(rows.find((r) => r.id === ids[0])?.state, "partial");
    await pay(ownerId, 11000, [{ obligationId: ids[0], paymentAmountMinor: 6000 }, { obligationId: ids[1], paymentAmountMinor: 5000 }]);
    ({ rows } = await account(ownerId));
    assert.ok(rows.every((r) => r.state === "paid"));
  });

  it("prevents over-allocation and overpayment; excess stays as credit", async () => {
    const { ownerId, ids } = await owing([5000]);
    await assert.rejects(pay(ownerId, 3000, [{ obligationId: ids[0], paymentAmountMinor: 4000 }]), /supera el importe disponible/);
    await assert.rejects(pay(ownerId, 9000, [{ obligationId: ids[0], paymentAmountMinor: 9000 }]), /supera el saldo/);
    await pay(ownerId, 9000, [{ obligationId: ids[0], paymentAmountMinor: 5000 }]);
    assert.equal(await svc.creditOf(prisma, ownerId, "USD"), 4000);
    await svc.registerRefund({ ownerId, date: today(), amountMinor: 1000, currency: "USD", methodId: null, reason: "Devolución acordada", idempotencyKey: key() }, admin);
    assert.equal(await svc.creditOf(prisma, ownerId, "USD"), 3000);
    await assert.rejects(svc.registerRefund({ ownerId, date: today(), amountMinor: 5000, currency: "USD", methodId: null, reason: "x", idempotencyKey: key() }, admin), /supera el saldo a favor/);
  });

  it("a pending payment is not a collection until confirmed", async () => {
    const { ownerId, ids } = await owing([5000]);
    const p = await pay(ownerId, 5000, [{ obligationId: ids[0], paymentAmountMinor: 5000 }], "USD", false);
    let { rows } = await account(ownerId);
    assert.equal(rows[0].paid, 0);
    await svc.confirmPayment(p.id, [{ obligationId: ids[0], paymentAmountMinor: 5000 }], admin);
    ({ rows } = await account(ownerId));
    assert.equal(rows[0].state, "paid");
  });

  it("reversing a payment reopens the debt", async () => {
    const { ownerId, ids } = await owing([5000]);
    const p = await pay(ownerId, 5000, [{ obligationId: ids[0], paymentAmountMinor: 5000 }]);
    await svc.reversePayment(p.id, "Transferencia rechazada", admin);
    const { rows } = await account(ownerId);
    assert.equal(rows[0].outstanding, 5000);
  });

  it("cross-currency allocations need a documented rate", async () => {
    const { ownerId, ids } = await owing([100000]); // USD 1,000
    await assert.rejects(pay(ownerId, 50000000, [{ obligationId: ids[0], paymentAmountMinor: 50000000 }], "ARS"), /tipo de cambio/);
    await pay(ownerId, 60000000, [{ obligationId: ids[0], paymentAmountMinor: 60000000, fx: { rate: "0.00083333", date: today(), source: "TC oficial BNA vendedor" } }], "ARS");
    const { rows, totals } = await account(ownerId);
    assert.equal(rows[0].paid, 50000); // ARS 600,000 x 0.00083333 = USD 499.998 -> 500.00
    assert.equal(totals.length, 1); // only the USD obligation: nothing summed across currencies
    const alloc = await prisma.finAllocation.findFirstOrThrow({ where: { obligationId: ids[0] } });
    assert.equal(alloc.fxSource, "TC oficial BNA vendedor");
  });

  it("cancelling a charge with payments applied is refused; without, it leaves the balance", async () => {
    const { ownerId, ids } = await owing([5000, 7000]);
    const p = await pay(ownerId, 5000, [{ obligationId: ids[0], paymentAmountMinor: 5000 }]);
    const ch0 = (await prisma.finObligation.findUniqueOrThrow({ where: { id: ids[0] } })).chargeId;
    await assert.rejects(svc.cancelCharge(ch0, "error", admin), /pagos imputados/);
    const ch1 = (await prisma.finObligation.findUniqueOrThrow({ where: { id: ids[1] } })).chargeId;
    await svc.cancelCharge(ch1, "Cargado por error", admin);
    const { rows, totals } = await account(ownerId);
    assert.equal(rows.find((r) => r.id === ids[1])?.state, "cancelled"); // still visible
    assert.equal(totals[0].outstanding, 0);
    assert.ok(p.id);
  });

  it("discounts are adjustments, never below what was paid", async () => {
    const { ownerId, ids } = await owing([10000]);
    await svc.addAdjustment(ids[0], { kind: "discount", amountMinor: 1500, reason: "Bonificación" }, admin);
    await pay(ownerId, 8000, [{ obligationId: ids[0], paymentAmountMinor: 8000 }]);
    await assert.rejects(svc.addAdjustment(ids[0], { kind: "discount", amountMinor: 1000, reason: "x" }, admin), /por debajo de lo ya pagado/);
    const { rows } = await account(ownerId);
    assert.equal(rows[0].final, 8500);
    assert.equal(rows[0].outstanding, 500);
  });

  it("overdue is derived from due date and balance", async () => {
    const { ownerId } = await owing([1000]); // due 2027-01-10
    const rows = await q.loadObligations({ ownerId }, "2027-02-01");
    assert.equal(rows[0].state, "overdue");
    const before = await q.loadObligations({ ownerId }, "2027-01-01");
    assert.equal(before[0].state, "pending");
  });
});

describe("payment requests and customer reports", () => {
  it("a request never duplicates or cancels debt", async () => {
    const { barrel, owners } = await barrelWith(["Req"]);
    const [ch] = await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, barrelId: barrel.id, unitPriceMinor: 20000, label: "Extra" })], admin);
    const ob = await prisma.finObligation.findFirstOrThrow({ where: { chargeId: ch.id } });
    const req = await svc.createPaymentRequest({ ownerId: owners[0].id, items: [{ obligationId: ob.id, amountMinor: 20000 }], deadline: null, issue: true }, admin);
    assert.equal(await prisma.finObligation.count({ where: { ownerId: owners[0].id } }), 1);
    await svc.cancelPaymentRequest(req.id, admin);
    const { rows } = await account(owners[0].id);
    assert.equal(rows[0].outstanding, 20000);
    await assert.rejects(svc.createPaymentRequest({ ownerId: owners[0].id, items: [{ obligationId: ob.id, amountMinor: 30000 }], deadline: null, issue: true }, admin), /supera el saldo/);
  });

  it("a reported payment waits for verification and can be rejected", async () => {
    const { barrel, owners } = await barrelWith(["Rep"]);
    const p = await svc.reportPaymentFromCustomer({ barrelId: barrel.id, ownerId: owners[0].id, date: today(), amountMinor: 5000, currency: "USD", methodId: null, reference: "TRX-1" }, { type: "barrel", id: barrel.id });
    assert.equal(p.status, "pending");
    assert.equal(await svc.creditOf(prisma, owners[0].id, "USD"), 0);
    await svc.rejectPayment(p.id, "No se encontró la transferencia", admin);
    assert.equal((await prisma.finPayment.findUniqueOrThrow({ where: { id: p.id } })).status, "rejected");
    const other = await barrelWith(["Ajeno"]);
    await assert.rejects(svc.reportPaymentFromCustomer({ barrelId: barrel.id, ownerId: other.owners[0].id, date: today(), amountMinor: 100, currency: "USD", methodId: null }, { type: "barrel", id: barrel.id }), /quién realizó/);
  });

  it("a reported payment already registered by hand is closed as «Ya registrado» without allocating twice", async () => {
    const { barrel, owners } = await barrelWith(["Dup"]);
    const ownerId = owners[0].id;
    const [ch] = await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId, barrelId: barrel.id, unitPriceMinor: 8000, label: "Extra" })], admin);
    const ob = await prisma.finObligation.findFirstOrThrow({ where: { chargeId: ch.id } });
    // Staff loaded the transfer by hand and allocated it...
    const manual = await svc.registerPayment({ ownerId, date: today(), amountMinor: 5000, currency: "USD", methodId: null, allocations: [{ obligationId: ob.id, paymentAmountMinor: 5000 }], idempotencyKey: key(), confirm: true }, admin);
    // ...and the customer reports the same transfer afterwards.
    const report = await svc.reportPaymentFromCustomer({ barrelId: barrel.id, ownerId, date: today(), amountMinor: 5000, currency: "USD", methodId: null, reference: "TRX-9" }, { type: "barrel", id: barrel.id });

    const other = await barrelWith(["Otro"]);
    const foreign = await svc.registerPayment({ ownerId: other.owners[0].id, date: today(), amountMinor: 100, currency: "USD", methodId: null, allocations: [], idempotencyKey: key(), confirm: true }, admin);
    await assert.rejects(svc.markPaymentAlreadyRegistered(report.id, foreign.id, admin), /otro cliente/);
    const staffPending = await svc.registerPayment({ ownerId, date: today(), amountMinor: 700, currency: "USD", methodId: null, allocations: [], idempotencyKey: key(), confirm: false }, admin);
    await assert.rejects(svc.markPaymentAlreadyRegistered(staffPending.id, manual.id, admin), /informado por el cliente/);
    await svc.rejectPayment(staffPending.id, "Prueba", admin);

    await svc.markPaymentAlreadyRegistered(report.id, manual.id, admin);
    const closed = await prisma.finPayment.findUniqueOrThrow({ where: { id: report.id }, include: { allocations: true } });
    assert.equal(closed.status, "duplicate");
    assert.equal(closed.allocations.length, 0);
    assert.match(closed.notes ?? "", new RegExp(`\\(ID ${manual.id}\\)`));
    // The balance counts the manual payment once, and nothing is left pending or credited.
    const { rows } = await account(ownerId);
    assert.equal(rows[0].paid, 5000);
    assert.equal(rows[0].outstanding, 3000);
    assert.equal(await svc.creditOf(prisma, ownerId, "USD"), 0);
    assert.equal(await prisma.finPayment.count({ where: { ownerId, status: "pending" } }), 0);
    await assert.rejects(svc.markPaymentAlreadyRegistered(report.id, manual.id, admin), /no está pendiente/);
  });
});

describe("ownership", () => {
  it("unequal shares between co-owners add up to the charge total", async () => {
    const { barrel, owners } = await barrelWith(["Socio A", "Socio B"]);
    await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owners[0].id, conceptId: C.maintenance, barrelId: barrel.id, qtyMilli: 12000, unitPriceMinor: 6000, periodStart: "2027-01-01", periodEnd: "2027-12-31", label: null, shares: [{ ownerId: owners[0].id, percent: 7000 }, { ownerId: owners[1].id, percent: 3000 }] })], admin);
    const a = await account(owners[0].id);
    const b = await account(owners[1].id);
    assert.equal(a.totals[0].outstanding + b.totals[0].outstanding, 72000);
    assert.equal(a.totals[0].outstanding, 50400);
  });

  it("a charge cannot be assigned to someone who never owned the barrel", async () => {
    const { barrel } = await barrelWith(["Cliente"]);
    const stranger = await prisma.owner.create({ data: { name: "Extraño" } });
    await assert.rejects(svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: stranger.id, barrelId: barrel.id, label: "X" })], admin), /no es ni fue cliente/);
  });

  it("a customer with several barrels has one consolidated account without double counting", async () => {
    const one = await barrelWith(["Multi"]);
    const owner = one.owners[0];
    const two = await barrelWith([]);
    await prisma.barrelOwnership.create({ data: { barrelId: two.barrel.id, ownerId: owner.id } });
    for (const b of [one.barrel, two.barrel]) {
      await svc.createCharges({ kind: "charge", key: key() }, [line({ ownerId: owner.id, conceptId: C.barrel_purchase, barrelId: b.id, unitPriceMinor: 190736, label: null })], admin);
    }
    const accounts = await q.loadAccounts();
    const acc = accounts.find((a) => a.ownerId === owner.id)!;
    assert.equal(acc.barrels.length, 2);
    assert.equal(acc.totals[0].outstanding, 381472);
  });
});

describe("opening balances", () => {
  it("opening balance + historical payment do not double count", async () => {
    const { barrel, owners } = await barrelWith(["Hist"]);
    const [ch] = await svc.createCharges({ kind: "opening", key: key() }, [line({ ownerId: owners[0].id, kind: "opening_balance", barrelId: barrel.id, unitPriceMinor: 380486, label: "Saldo inicial al 01/12/2026" })], admin);
    const ob = await prisma.finObligation.findFirstOrThrow({ where: { chargeId: ch.id } });
    await svc.registerPayment({ ownerId: owners[0].id, date: today(), amountMinor: 100000, currency: "USD", methodId: null, allocations: [{ obligationId: ob.id, paymentAmountMinor: 100000 }], idempotencyKey: key(), confirm: true, opening: true }, admin);
    const { rows } = await account(owners[0].id);
    assert.equal(rows[0].kind, "opening_balance");
    assert.equal(rows[0].outstanding, 280486);
    // Opening balances have no automatic duplicate key; the admin screen warns instead.
    assert.equal((await prisma.finCharge.findUniqueOrThrow({ where: { id: ch.id } })).priceSource, "opening");
  });
});

describe("audit", () => {
  it("every operation leaves an audit entry with the responsible user", async () => {
    const count = await prisma.auditLog.count({ where: { action: { startsWith: "finance." }, actorId: "admin-1" } });
    assert.ok(count > 20);
  });
});
