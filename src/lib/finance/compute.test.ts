// Run with: npm test — pure functions, no database.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chargeStatus, computeAccountView, isVisible, todayInArgentina } from "./compute";
import { DEMO_SCENARIOS, demoLedger } from "./fixtures";
import { formatDate, formatMoney } from "./format";
import type { ChargeRecord, Ledger, PaymentRecord } from "./types";

const TODAY = "2026-11-29";
const B = { kind: "barrel" } as const;
const single = { activeOwnerIds: ["o1"] };
const shared = { activeOwnerIds: ["o1", "o2"] };

const charge = (over: Partial<ChargeRecord> & { id: string }): ChargeRecord => ({
  concept: { key: "c", label: "Concepto" },
  amount: 100_00,
  currency: "ARS",
  responsibility: B,
  ...over,
});
const payment = (over: Partial<PaymentRecord> & { id: string }): PaymentRecord => ({
  date: "2026-01-01",
  amount: 100_00,
  currency: "ARS",
  allocations: [],
  responsibility: B,
  ...over,
});
const loaded = (l: Ledger, scope = single) => {
  const v = computeAccountView(l, { today: TODAY, scope });
  assert.equal(v.state, "loaded");
  if (v.state !== "loaded") throw new Error("unreachable");
  return v;
};

describe("chargeStatus", () => {
  it("paid, pending, partial, overdue", () => {
    assert.equal(chargeStatus(100, 100, "2026-01-01", TODAY), "pagado");
    assert.equal(chargeStatus(100, 0, "2026-12-31", TODAY), "pendiente");
    assert.equal(chargeStatus(100, 40, "2026-12-31", TODAY), "parcial");
    assert.equal(chargeStatus(100, 40, "2026-11-28", TODAY), "vencido");
    assert.equal(chargeStatus(100, 0, "2026-11-28", TODAY), "vencido");
  });
  it("is due (not overdue) on its due date", () => {
    assert.equal(chargeStatus(100, 0, TODAY, TODAY), "pendiente");
  });
  it("never marks overdue without a due date", () => {
    assert.equal(chargeStatus(100, 0, null, TODAY), "pendiente");
    assert.equal(chargeStatus(100, 10, null, TODAY), "parcial");
  });
});

describe("computeAccountView", () => {
  it("no data → not_loaded (never zero balances or 'al día')", () => {
    assert.deepEqual(computeAccountView(null, { today: TODAY, scope: single }), { state: "not_loaded" });
  });

  it("partial payments: multiple payments against one charge", () => {
    const v = loaded({
      asOf: TODAY,
      charges: [charge({ id: "c1", amount: 1000_00, dueDate: "2027-01-10" })],
      payments: [
        payment({ id: "p1", amount: 300_00, allocations: [{ chargeId: "c1", amount: 300_00 }] }),
        payment({ id: "p2", amount: 200_00, allocations: [{ chargeId: "c1", amount: 200_00 }] }),
      ],
    });
    const c = v.charges[0];
    assert.equal(c.paid, 500_00);
    assert.equal(c.outstanding, 500_00);
    assert.equal(c.status, "parcial");
    assert.equal(v.payments.length, 2);
  });

  it("uses reportedPaidAmount only when no allocations exist", () => {
    const v = loaded({ asOf: null, charges: [charge({ id: "c1", amount: 100_00, reportedPaidAmount: 100_00 })], payments: [] });
    assert.equal(v.charges[0].status, "pagado");
    const w = loaded({
      asOf: null,
      charges: [charge({ id: "c1", amount: 100_00, reportedPaidAmount: 100_00 })],
      payments: [payment({ id: "p", amount: 10_00, allocations: [{ chargeId: "c1", amount: 10_00 }] })],
    });
    assert.equal(w.charges[0].paid, 10_00);
  });

  it("orders upcoming chronologically and leaves out paid and undated charges", () => {
    const v = loaded({
      asOf: TODAY,
      charges: [
        charge({ id: "late", dueDate: "2027-05-01" }),
        charge({ id: "soon", dueDate: "2026-12-05" }),
        charge({ id: "overdue", dueDate: "2026-10-01" }),
        charge({ id: "nodate", dueDate: null }),
        charge({ id: "paid", dueDate: "2026-12-01", reportedPaidAmount: 100_00 }),
      ],
      payments: [],
    });
    assert.deepEqual(v.upcoming.map((c) => c.id), ["overdue", "soon", "late"]);
    assert.equal(v.charges.find((c) => c.id === "nodate")?.status, "pendiente");
  });

  it("never adds different currencies together", () => {
    const v = loaded({
      asOf: TODAY,
      charges: [charge({ id: "u", currency: "USD", amount: 3500_00 }), charge({ id: "a", currency: "ARS", amount: 520000_00 })],
      payments: [
        // A USD payment wrongly allocated to an ARS charge must not count.
        payment({ id: "x", currency: "USD", amount: 100_00, allocations: [{ chargeId: "a", amount: 100_00 }] }),
      ],
    });
    assert.deepEqual(
      v.summary.map((s) => [s.currency, s.charged, s.paid]),
      [["USD", 3500_00, 0], ["ARS", 520000_00, 0]]
    );
  });

  it("a payment cannot apply more than its own amount", () => {
    const v = loaded({
      asOf: TODAY,
      charges: [charge({ id: "c1", amount: 100_00 }), charge({ id: "c2", amount: 100_00 })],
      payments: [payment({ id: "p", amount: 120_00, allocations: [{ chargeId: "c1", amount: 100_00 }, { chargeId: "c2", amount: 100_00 }] })],
    });
    assert.equal(v.charges.find((c) => c.id === "c1")!.paid, 100_00);
    assert.equal(v.charges.find((c) => c.id === "c2")!.paid, 20_00);
  });

  it("summary overdue = outstanding of overdue charges only", () => {
    const v = loaded({
      asOf: TODAY,
      charges: [charge({ id: "o", amount: 100_00, dueDate: "2026-01-01" }), charge({ id: "f", amount: 50_00, dueDate: "2027-01-01" })],
      payments: [payment({ id: "p", amount: 30_00, allocations: [{ chargeId: "o", amount: 30_00 }] })],
    });
    assert.deepEqual(v.summary[0], { currency: "ARS", charged: 150_00, paid: 30_00, outstanding: 120_00, overdue: 70_00 });
  });

  it("re-delivered ids replace (no duplicates on re-import) and void rows disappear", () => {
    const v = loaded({
      asOf: TODAY,
      charges: [charge({ id: "c1", amount: 100_00 }), charge({ id: "c1", amount: 150_00 }), charge({ id: "c2", void: true })],
      payments: [],
    });
    assert.equal(v.charges.length, 1);
    assert.equal(v.charges[0].amount, 150_00);
  });

  it("drops malformed rows instead of showing wrong numbers", () => {
    const v = loaded({
      asOf: TODAY,
      charges: [charge({ id: "neg", amount: -5 }), charge({ id: "float", amount: 10.5 }), charge({ id: "cur", currency: "pesos" }), charge({ id: "ok" })],
      payments: [],
    });
    assert.deepEqual(v.charges.map((c) => c.id), ["ok"]);
  });

  it("does not invent a due date from a malformed one", () => {
    const v = loaded({ asOf: TODAY, charges: [charge({ id: "c", dueDate: "31/12/2026" })], payments: [] });
    assert.equal(v.charges[0].dueDate, null);
    assert.equal(v.upcoming.length, 0);
  });

  it("labels productions only from this barrel's map", () => {
    const v = computeAccountView(
      { asOf: TODAY, charges: [charge({ id: "a", productionId: "w1" }), charge({ id: "b", productionId: "other-barrel-wine" })], payments: [] },
      { today: TODAY, scope: single, productionLabels: { w1: "Malbec 2024" } }
    );
    if (v.state !== "loaded") throw new Error();
    assert.equal(v.charges.find((c) => c.id === "a")!.productionLabel, "Malbec 2024");
    assert.equal(v.charges.find((c) => c.id === "b")!.productionLabel, null);
  });
});

describe("shared ownership privacy", () => {
  const ledger: Ledger = {
    asOf: TODAY,
    charges: [charge({ id: "barrel" }), charge({ id: "mine", responsibility: { kind: "owners", ownerIds: ["o1"] } })],
    payments: [payment({ id: "pm", responsibility: { kind: "owners", ownerIds: ["o1"] }, allocations: [{ chargeId: "mine", amount: 100_00 }] })],
  };

  it("single-owner barrel sees its owner's individual items", () => {
    const v = loaded(ledger, single);
    assert.deepEqual(v.charges.map((c) => c.id).sort(), ["barrel", "mine"]);
    assert.equal(v.withheldIndividualItems, false);
  });

  it("shared barrel (shared PIN) only sees barrel-level items and is told something is withheld", () => {
    const v = loaded(ledger, shared);
    assert.deepEqual(v.charges.map((c) => c.id), ["barrel"]);
    assert.equal(v.payments.length, 0);
    assert.equal(v.withheldIndividualItems, true);
    assert.equal(v.summary[0].charged, 100_00); // totals never include withheld items
  });

  it("items of several owners are never shown through a shared PIN", () => {
    assert.equal(isVisible({ kind: "owners", ownerIds: ["o1", "o2"] }, shared), false);
    assert.equal(isVisible({ kind: "owners", ownerIds: ["o1", "o2"] }, single), false);
    assert.equal(isVisible({ kind: "owners", ownerIds: ["o2"] }, single), false);
    assert.equal(isVisible(B, shared), true);
  });

  it("never splits a charge among owners", () => {
    const v = loaded({ asOf: TODAY, charges: [charge({ id: "c", amount: 300_00 })], payments: [] }, { activeOwnerIds: ["a", "b", "c"] });
    assert.equal(v.charges[0].amount, 300_00);
  });
});

describe("demo fixtures", () => {
  const ctx = { today: TODAY, productionIds: ["wine-current", "wine-previous"] };

  it("cover every scenario and are clearly fictional", () => {
    for (const s of DEMO_SCENARIOS) {
      const l = demoLedger(s.key, ctx);
      if (s.key === "sin-datos") assert.equal(l, null);
      else {
        assert.ok(l!.charges.every((c) => c.id.startsWith("demo-")));
        assert.ok(l!.payments.every((p) => p.id.startsWith("demo-") && p.source === "demo"));
      }
    }
  });

  it("the one-time barrel purchase appears once even with two wines; bottling once per wine", () => {
    const v = loaded(demoLedger("completa", ctx)!);
    assert.equal(v.charges.filter((c) => c.conceptKey === "compra-barrica").length, 1);
    assert.equal(v.charges.find((c) => c.conceptKey === "compra-barrica")!.productionLabel, null);
    const bottling = v.charges.filter((c) => c.conceptKey === "embotellado");
    assert.equal(bottling.length, 2);
    assert.notEqual(bottling[0].id, bottling[1].id);
  });

  it("'completa' covers paid, upcoming, partial, overdue and no-due-date", () => {
    const v = loaded(demoLedger("completa", ctx)!);
    const statuses = new Set(v.charges.map((c) => c.status));
    for (const s of ["pagado", "pendiente", "parcial", "vencido"]) assert.ok(statuses.has(s as never), s);
    assert.ok(v.charges.some((c) => c.dueDate === null && c.outstanding > 0));
    assert.deepEqual(v.summary.map((s) => s.currency), ["USD", "ARS"]);
  });

  it("'al-dia' has nothing outstanding", () => {
    const v = loaded(demoLedger("al-dia", ctx)!);
    assert.ok(v.summary.every((s) => s.outstanding === 0));
  });

  it("'compartida' withholds the co-owners' individual items", () => {
    const v = loaded(demoLedger("compartida", ctx)!, shared);
    assert.equal(v.withheldIndividualItems, true);
    assert.ok(v.charges.every((c) => !c.individual));
  });
});

describe("formatting", () => {
  it("es-AR money per currency, no conversion", () => {
    assert.match(formatMoney(3500_00, "USD"), /3\.500/);
    assert.match(formatMoney(3500_00, "USD"), /US\$/);
    assert.match(formatMoney(1234_50, "ARS"), /1\.234,50/);
  });
  it("dates without time-zone shift", () => {
    assert.equal(formatDate("2027-01-01"), "1 de enero de 2027");
    assert.equal(formatDate(null), null);
  });
  it("today in Argentina", () => {
    assert.equal(todayInArgentina(new Date("2026-11-30T02:00:00Z")), "2026-11-29");
  });
});

describe("finance module extras (database source)", () => {
  it("scheduled (estimated) charges are listed apart and never counted", () => {
    const v = loaded({ asOf: TODAY, charges: [charge({ id: "a", amount: 50_00, dueDate: "2026-12-10" }), charge({ id: "s", amount: 999_00, dueDate: "2027-05-01", scheduled: true })], payments: [] });
    assert.deepEqual(v.charges.map((c) => c.id), ["a"]);
    assert.deepEqual(v.scheduled.map((c) => c.id), ["s"]);
    assert.equal(v.summary[0].outstanding, 50_00);
    assert.equal(v.upcoming.length, 1);
  });

  it("payment requests follow the shared-PIN privacy rule; reports and instructions pass through", () => {
    const l: Ledger = {
      asOf: TODAY,
      charges: [],
      payments: [],
      extras: {
        requests: [{ id: "r1", currency: "USD", amount: 100, pending: 100, deadline: null, items: ["Mantenimiento"], message: null, responsibility: { kind: "owners", ownerIds: ["o1"] } }],
        pendingReports: [{ id: "p1", date: TODAY, amount: 100, currency: "USD", status: "pending" }],
        instructions: "Alias: bodega",
      },
    };
    const mine = loaded(l, single);
    assert.equal(mine.requests.length, 1);
    assert.equal("responsibility" in mine.requests[0], false);
    const sh = loaded(l, shared);
    assert.equal(sh.requests.length, 0);
    assert.equal(sh.withheldIndividualItems, true);
    assert.equal(sh.pendingReports.length, 1);
    assert.equal(sh.instructions, "Alias: bodega");
  });

  it("explicit appliedTo labels override allocations for display", () => {
    const v = loaded({ asOf: TODAY, charges: [charge({ id: "a" })], payments: [payment({ id: "p", appliedTo: ["Barrica (cuota 1 de 2)"] })] });
    assert.deepEqual(v.payments[0].appliedTo, ["Barrica (cuota 1 de 2)"]);
  });
});
