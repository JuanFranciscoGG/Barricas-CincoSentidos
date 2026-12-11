// Run with: npm test
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupScheduled } from "./group-scheduled";
import type { ChargeView } from "./types";

const c = (id: string, conceptKey: string, conceptLabel: string, amount: number, dueDate: string): ChargeView => ({
  id, conceptKey, conceptLabel, description: null, periodLabel: conceptKey === "maintenance" ? "2026-12 a 2027-11" : null, productionLabel: null,
  currency: "USD", amount, paid: 0, outstanding: amount, issueDate: null, dueDate, status: "pendiente", individual: false,
});

describe("future estimates grouping", () => {
  it("folds installments into one line and keeps one-offs apart, soonest first", () => {
    const items = [
      c("b", "bottle", "Embotellado", 900_00, "2027-12-11"),
      ...Array.from({ length: 11 }, (_, i) => c(`m${i}`, "maintenance", `Mantenimiento (cuota ${i + 2} de 12)`, 60_00, `2027-${String(i + 1).padStart(2, "0")}-11`)),
    ];
    const g = groupScheduled(items);
    assert.equal(g.length, 2);
    assert.deepEqual([g[0].label, g[0].count, g[0].each, g[0].total, g[0].firstDue, g[0].lastDue], ["Mantenimiento", 11, 60_00, 660_00, "2027-01-11", "2027-11-11"]);
    assert.deepEqual([g[1].label, g[1].count], ["Embotellado", 1]);
  });

  it("drops the per-item amount when items differ", () => {
    const g = groupScheduled([c("a", "maintenance", "Mantenimiento (cuota 1 de 2)", 60_00, "2027-01-11"), c("b", "maintenance", "Mantenimiento (cuota 2 de 2)", 70_00, "2027-02-11")]);
    assert.equal(g[0].each, null);
    assert.equal(g[0].total, 130_00);
  });
});
