// Run with: npm test
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { addMonths, convertMinor, lineTotal, parseMoney, parsePercentList, parseQuantity, parseRate, splitByWeights } from "./money";
import {
  bucketOf,
  catalogPriceOn,
  chargeLine,
  creditByCurrency,
  dedupePlan,
  defaultQuantityMilli,
  obligationFigures,
  periodsOverlap,
  planObligations,
  requestState,
  resolvePrice,
  applyDiscountBp,
  suggestAllocation,
  validateAllocations,
  yearPeriod,
  type OpenObligation,
} from "./rules";

const TODAY = "2027-03-10";

describe("money parsing", () => {
  it("reads es-AR and plain amounts into cents", () => {
    assert.equal(parseMoney("1.907,36"), 190736);
    assert.equal(parseMoney("1907.36"), 190736);
    assert.equal(parseMoney("1907,36"), 190736);
    assert.equal(parseMoney("US$ 60"), 6000);
    assert.equal(parseMoney("1.907"), 190700); // thousands separator
    assert.equal(parseMoney("2,5"), 250);
    assert.equal(parseMoney("-5"), null);
    assert.equal(parseMoney("1,234"), null); // three decimals with a comma: rejected, never guessed
    assert.equal(parseMoney("abc"), null);
  });
  it("reads quantities in milli units", () => {
    assert.equal(parseQuantity("225"), 225000);
    assert.equal(parseQuantity("12,5"), 12500);
    assert.equal(parseQuantity("0.375"), 375);
    assert.equal(parseQuantity("1.500"), 1500000);
  });
  it("multiplies without floating point drift", () => {
    assert.equal(lineTotal(225000, 250), 56250); // 225 L x USD 2.50 = 562.50 (workbook)
    assert.equal(lineTotal(12000, 6000), 72000); // 12 months x 60 = 720
    assert.equal(lineTotal(300000, 110), 33000); // 300 x 1.10 = 330
    assert.equal(lineTotal(1000, 190736), 190736);
    assert.equal(lineTotal(333, 100), 33); // 0.333 x 1.00 = 0.333 -> 0.33
    assert.equal(lineTotal(335, 100), 34); // half-up
  });
  it("converts currencies only with an explicit rate", () => {
    assert.equal(parseRate("1.250,5"), "1250.5");
    assert.equal(parseRate("0"), null);
    assert.equal(convertMinor(10000, "1250.5"), 12505000); // USD 100 -> ARS 125,050
    assert.equal(convertMinor(12505000, "0.00079968"), 10000);
  });
  it("splits exactly", () => {
    assert.deepEqual(splitByWeights(100, [1, 1, 1]), [34, 33, 33]);
    assert.deepEqual(splitByWeights(50000, [6000, 4000]), [30000, 20000]);
    assert.equal(splitByWeights(190736, [3333, 3333, 3334]).reduce((a, b) => a + b, 0), 190736);
    assert.deepEqual(parsePercentList("50,50", 2), [5000, 5000]);
    assert.equal(parsePercentList("50,40", 2), null);
  });
  it("adds months clamping to month end", () => {
    assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
    assert.equal(addMonths("2027-11-15", 3), "2028-02-15");
  });
});

describe("workbook figures", () => {
  it("year 1 total of the template is reproduced from the catalog prices", () => {
    const lines = [
      lineTotal(1000, 190736), // barrica
      lineTotal(225000, 250), // vino
      lineTotal(12000, 6000), // mantenimiento
      lineTotal(300000, 110), // botella
      lineTotal(300000, 40), // tapón
      lineTotal(300000, 55), // fraccionamiento
    ];
    assert.equal(lines.reduce((a, b) => a + b, 0), 380486); // USD 3,804.86
  });
  it("year 4 with renovadores", () => {
    const lines = [lineTotal(1000, 16000), lineTotal(225000, 250), lineTotal(12000, 6000), lineTotal(300000, 110), lineTotal(300000, 40), lineTotal(300000, 55)];
    assert.equal(lines.reduce((a, b) => a + b, 0), 205750); // USD 2,057.50
  });
});

describe("obligation figures", () => {
  const base = { status: "confirmed", amountMinor: 10000, adjustmentsMinor: 0, allocatedMinor: 0, dueDate: "2027-04-01" as string | null };
  it("derives states", () => {
    assert.equal(obligationFigures(base, TODAY).state, "pending");
    assert.equal(obligationFigures({ ...base, allocatedMinor: 4000 }, TODAY).state, "partial");
    assert.equal(obligationFigures({ ...base, allocatedMinor: 10000 }, TODAY).state, "paid");
    assert.equal(obligationFigures({ ...base, dueDate: "2027-03-01" }, TODAY).state, "overdue");
    assert.equal(obligationFigures({ ...base, dueDate: null }, TODAY).state, "pending"); // unknown due date is never overdue
    assert.equal(obligationFigures({ ...base, status: "scheduled", dueDate: "2027-01-01" }, TODAY).state, "scheduled");
    const c = obligationFigures({ ...base, status: "cancelled" }, TODAY);
    assert.equal(c.state, "cancelled");
    assert.equal(c.outstanding, 0);
  });
  it("applies discounts / adjustments on top", () => {
    const f = obligationFigures({ ...base, adjustmentsMinor: -1500, allocatedMinor: 8500 }, TODAY);
    assert.equal(f.final, 8500);
    assert.equal(f.state, "paid");
  });
});

describe("pricing precedence", () => {
  const prices = [
    { id: "p1", version: 1, currency: "USD", unitPriceMinor: 40000, effectiveFrom: "2026-01-01" },
    { id: "p2", version: 2, currency: "USD", unitPriceMinor: 45000, effectiveFrom: "2027-06-01" },
  ];
  it("uses the version in force on the date (history preserved)", () => {
    assert.equal(catalogPriceOn(prices, "2027-03-01")?.unitPriceMinor, 40000);
    assert.equal(catalogPriceOn(prices, "2027-06-01")?.unitPriceMinor, 45000);
    assert.equal(catalogPriceOn(prices, "2025-01-01"), null);
  });
  it("most specific agreement wins", () => {
    const agreements = [
      { id: "a-owner", scope: "owner" as const, ownerId: "o1", barrelId: null, productionId: null, currency: "USD", unitPriceMinor: 38000 },
      { id: "a-barrel", scope: "barrel" as const, ownerId: null, barrelId: "b1", productionId: null, currency: "USD", unitPriceMinor: 36000 },
      { id: "a-prod", scope: "production" as const, ownerId: null, barrelId: null, productionId: "w1", currency: "USD", unitPriceMinor: 35000 },
    ];
    assert.equal(resolvePrice(prices, agreements, { ownerId: "o1", barrelId: "b1", productionId: "w1", date: "2027-03-01" })?.source, "production");
    assert.equal(resolvePrice(prices, agreements, { ownerId: "o1", barrelId: "b1", date: "2027-03-01" })?.unitPriceMinor, 36000);
    assert.equal(resolvePrice(prices, agreements, { ownerId: "o1", barrelId: "b2", date: "2027-03-01" })?.source, "owner");
    const cat = resolvePrice(prices, agreements, { ownerId: "o9", date: "2027-03-01" });
    assert.equal(cat?.source, "catalog");
    assert.equal(cat?.priceVersion, 1);
  });

  it("applies customer discounts: concept rule beats the general discount", () => {
    const prices = [{ id: "p1", version: 1, currency: "USD", unitPriceMinor: 40000, effectiveFrom: "2027-01-01" }];
    const general = { id: "g", scope: "owner" as const, ownerId: "o1", barrelId: null, productionId: null, currency: null, unitPriceMinor: null, discountBp: 1000, allConcepts: true };
    const item = { id: "i", scope: "owner" as const, ownerId: "o1", barrelId: null, productionId: null, currency: null, unitPriceMinor: null, discountBp: 2500 };
    const g = resolvePrice(prices, [general], { ownerId: "o1", date: "2027-03-01" });
    assert.equal(g?.source, "owner_discount");
    assert.equal(g?.unitPriceMinor, 36000);
    assert.equal(g?.priceVersion, 1);
    assert.equal(resolvePrice(prices, [general, item], { ownerId: "o1", date: "2027-03-01" })?.unitPriceMinor, 30000);
    assert.equal(resolvePrice(prices, [general], { ownerId: "o2", date: "2027-03-01" })?.source, "catalog");
    // Half-up rounding: 333 cents − 10 % = 299,7 → 300.
    assert.equal(applyDiscountBp(333, 1000), 300);
    // A discount without a catalog price gives no suggestion.
    assert.equal(resolvePrice([], [general], { ownerId: "o1", date: "2027-03-01" }), null);
  });
});

describe("duplicate protection", () => {
  it("keys by frequency", () => {
    const once = dedupePlan({ conceptKey: "barrel_purchase", frequency: "once", barrelId: "b1", productionId: "w1", periodStart: null, periodEnd: null });
    assert.equal(once.key, "barrel_purchase:barrel:b1"); // not repeated per production
    const prod = dedupePlan({ conceptKey: "bottle", frequency: "per_production", barrelId: "b1", productionId: "w2", periodStart: null, periodEnd: null });
    assert.equal(prod.key, "bottle:production:w2");
    const m = dedupePlan({ conceptKey: "maintenance", frequency: "monthly", barrelId: "b1", productionId: null, periodStart: "2027-01-01", periodEnd: "2027-12-31" });
    assert.ok(m.checkPeriodOverlap);
    assert.ok(dedupePlan({ conceptKey: "maintenance", frequency: "monthly", barrelId: "b1", productionId: null, periodStart: null, periodEnd: null }).error);
    assert.equal(dedupePlan({ conceptKey: "x", frequency: "on_demand", barrelId: "b1", productionId: null, periodStart: null, periodEnd: null }).key, null);
  });
  it("detects overlapping periods", () => {
    const y = yearPeriod(2027);
    assert.deepEqual([y.start, y.end], ["2027-01-01", "2027-12-31"]);
    assert.ok(periodsOverlap(y, { start: "2027-12-01", end: "2027-12-31" }));
    assert.ok(!periodsOverlap(y, yearPeriod(2028)));
  });
});

describe("obligation planning", () => {
  it("unequal shares add up to the charge total exactly", () => {
    const parts = planObligations({ originalMinor: 50000, discountMinor: 0 }, [{ ownerId: "a", percent: 7000 }, { ownerId: "b", percent: 3000 }], { count: 1, firstDueDate: null, intervalMonths: 1 });
    assert.deepEqual(parts.map((p) => p.amountMinor), [35000, 15000]);
  });
  it("fixed contributions must equal the total", () => {
    assert.throws(() => planObligations({ originalMinor: 50000, discountMinor: 0 }, [{ ownerId: "a", fixedMinor: 30000 }, { ownerId: "b", fixedMinor: 10000 }], { count: 1, firstDueDate: null, intervalMonths: 1 }));
    const ok = planObligations({ originalMinor: 50000, discountMinor: 5000 }, [{ ownerId: "a", fixedMinor: 45000 }, { ownerId: "b", fixedMinor: 0 }], { count: 1, firstDueDate: null, intervalMonths: 1 });
    assert.deepEqual(ok.map((p) => p.amountMinor), [45000, 0]);
  });
  it("never assumes equal shares and rejects bad percentages", () => {
    assert.throws(() => planObligations({ originalMinor: 100, discountMinor: 0 }, [], { count: 1, firstDueDate: null, intervalMonths: 1 }));
    assert.throws(() => planObligations({ originalMinor: 100, discountMinor: 0 }, [{ ownerId: "a", percent: 5000 }], { count: 1, firstDueDate: null, intervalMonths: 1 }));
  });
  it("installments with percentages and due dates", () => {
    const parts = planObligations({ originalMinor: 380486, discountMinor: 0 }, [{ ownerId: "a", percent: 10000 }], { count: 2, percents: [5000, 5000], firstDueDate: "2027-01-31", intervalMonths: 6 });
    assert.deepEqual(parts.map((p) => [p.amountMinor, p.dueDate]), [[190243, "2027-01-31"], [190243, "2027-07-31"]]);
    const three = planObligations({ originalMinor: 100, discountMinor: 10 }, [{ ownerId: "a", percent: 10000 }], { count: 3, firstDueDate: null, intervalMonths: 1 });
    assert.equal(three.reduce((s, p) => s + p.amountMinor, 0), 90);
  });
  it("charge line with discount", () => {
    assert.deepEqual(chargeLine(12000, 6000, 7200), { originalMinor: 72000, discountMinor: 7200, totalMinor: 64800 });
    assert.throws(() => chargeLine(1000, 100, 200));
  });
});

describe("allocation", () => {
  const open: OpenObligation[] = [
    { id: "late", currency: "USD", outstanding: 5000, dueDate: "2027-05-01", createdAt: "2027-01-01", state: "pending" },
    { id: "early", currency: "USD", outstanding: 3000, dueDate: "2027-02-01", createdAt: "2027-01-02", state: "overdue" },
    { id: "ars", currency: "ARS", outstanding: 900000, dueDate: "2027-01-01", createdAt: "2027-01-01", state: "overdue" },
    { id: "est", currency: "USD", outstanding: 9000, dueDate: "2027-01-01", createdAt: "2027-01-01", state: "scheduled" },
  ];
  it("suggests oldest first, same currency, never estimated items", () => {
    assert.deepEqual(suggestAllocation(6000, "USD", open), [
      { obligationId: "early", amountMinor: 3000 },
      { obligationId: "late", amountMinor: 3000 },
    ]);
  });
  const map = new Map(open.map((o) => [o.id, o]));
  it("rejects over-allocation of the payment and overpayment of an obligation", () => {
    assert.throws(() => validateAllocations({ currency: "USD", availableMinor: 4000 }, [{ obligationId: "early", paymentAmountMinor: 3000 }, { obligationId: "late", paymentAmountMinor: 2000 }], map));
    assert.throws(() => validateAllocations({ currency: "USD", availableMinor: 9000 }, [{ obligationId: "early", paymentAmountMinor: 3500 }], map));
    assert.throws(() => validateAllocations({ currency: "USD", availableMinor: 9000 }, [{ obligationId: "est", paymentAmountMinor: 100 }], map));
  });
  it("requires an explicit documented rate across currencies", () => {
    assert.throws(() => validateAllocations({ currency: "USD", availableMinor: 10000 }, [{ obligationId: "ars", paymentAmountMinor: 500 }], map));
    const ok = validateAllocations({ currency: "USD", availableMinor: 10000 }, [{ obligationId: "ars", paymentAmountMinor: 500, fx: { rate: "1200", date: "2027-03-01", source: "BNA vendedor" } }], map);
    assert.equal(ok[0].amountMinor, 600000);
  });
  it("credit counts only confirmed payments", () => {
    const c = creditByCurrency([
      { kind: "payment", status: "confirmed", currency: "USD", amountMinor: 10000, allocatedMinor: 7000 },
      { kind: "payment", status: "pending", currency: "USD", amountMinor: 99999, allocatedMinor: 0 },
      { kind: "payment", status: "reversed", currency: "USD", amountMinor: 5000, allocatedMinor: 0 },
      { kind: "refund", status: "confirmed", currency: "USD", amountMinor: 1000, allocatedMinor: 0 },
    ]);
    assert.equal(c.get("USD"), 2000);
  });
});

describe("requests, buckets, quantities", () => {
  it("derives request state from what is still owed", () => {
    const items = (left: number) => [{ requestedMinor: 1000, outstandingNowMinor: left }];
    assert.equal(requestState({ status: "issued", deadline: "2027-04-01", items: items(1000) }, TODAY), "issued");
    assert.equal(requestState({ status: "issued", deadline: "2027-04-01", items: items(400) }, TODAY), "partially_fulfilled");
    assert.equal(requestState({ status: "issued", deadline: "2027-01-01", items: items(400) }, TODAY), "expired");
    assert.equal(requestState({ status: "issued", deadline: "2027-01-01", items: items(0) }, TODAY), "fulfilled");
    assert.equal(requestState({ status: "cancelled", deadline: null, items: items(1000) }, TODAY), "cancelled");
  });
  it("buckets dates", () => {
    assert.equal(bucketOf("2027-03-10", "week").key, "2027-03-08");
    assert.equal(bucketOf("2027-03-10", "quarter").key, "2027-Q1");
    assert.equal(bucketOf("2027-03-10", "month").key, "2027-03");
  });
  it("default quantities come from the production when available", () => {
    assert.equal(defaultQuantityMilli({ quantitySource: "production_liters", defaultQuantityMilli: 225000 }, { productionLiters: 220 }), 220000);
    assert.equal(defaultQuantityMilli({ quantitySource: "bottling_bottles", defaultQuantityMilli: 300000 }, { bottles: null }), 300000);
  });
});
