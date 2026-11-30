// Run with: npm test
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { agingBandKeyFor, agingMonths } from "./aging";

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const start = at(2026, 2, 1); // filled Feb 1, 2026
const band = (now: Date) => agingBandKeyFor(agingMonths(start, now));

describe("aging months (calendar anniversaries)", () => {
  it("turns over exactly on each monthly anniversary", () => {
    assert.equal(agingMonths(start, at(2026, 2, 1)), 0);
    assert.equal(agingMonths(start, at(2026, 3, 1)), 1);
    assert.equal(agingMonths(start, at(2026, 4, 30, 23, 59)), 2);
    assert.equal(agingMonths(start, at(2026, 5, 1)), 3);
    assert.equal(agingMonths(start, at(2027, 2, 1)), 12);
  });

  it("starts on the 29th–31st reach their anniversary on the last day of shorter months", () => {
    assert.equal(agingMonths(at(2026, 1, 31), at(2026, 2, 27)), 0);
    assert.equal(agingMonths(at(2026, 1, 31), at(2026, 2, 28)), 1);
    assert.equal(agingMonths(at(2026, 1, 31), at(2026, 4, 29)), 2);
    assert.equal(agingMonths(at(2026, 1, 31), at(2026, 4, 30)), 3);
    assert.equal(agingMonths(at(2028, 2, 29), at(2029, 2, 28)), 12);
  });

  it("is 0 without a valid start date or for a future one", () => {
    assert.equal(agingMonths(null), 0);
    assert.equal(agingMonths("not a date"), 0);
    assert.equal(agingMonths(at(2027, 1, 1), at(2026, 1, 1)), 0);
    assert.equal(agingMonths(start.toISOString(), at(2026, 5, 1)), 3);
  });
});

describe("aging stage selection", () => {
  const cases: [string, Date, string][] = [
    ["0 months", at(2026, 2, 1), "band-0-3-months"],
    ["1 month", at(2026, 3, 1), "band-0-3-months"],
    ["immediately before 3 months", at(2026, 4, 30, 23, 59), "band-0-3-months"],
    ["exactly 3 months", at(2026, 5, 1), "band-3-6-months"],
    ["5 months", at(2026, 7, 1), "band-3-6-months"],
    ["immediately before 6 months", at(2026, 7, 31, 23, 59), "band-3-6-months"],
    ["exactly 6 months", at(2026, 8, 1), "band-6-10-months"],
    ["8 months", at(2026, 10, 1), "band-6-10-months"],
    ["immediately before 10 months", at(2026, 11, 30, 23, 59), "band-6-10-months"],
    ["exactly 10 months", at(2026, 12, 1), "band-10-plus-months"],
    ["12 months", at(2027, 2, 1), "band-10-plus-months"],
    ["14 months", at(2027, 4, 1), "band-10-plus-months"],
    ["18 months", at(2027, 8, 1), "band-10-plus-months"],
    ["24 months", at(2028, 2, 1), "band-10-plus-months"],
  ];
  for (const [label, now, expected] of cases) {
    it(label, () => assert.equal(band(now), expected));
  }

  it("covers every month from 0 to 60 with no gaps, in order", () => {
    const order = ["band-0-3-months", "band-3-6-months", "band-6-10-months", "band-10-plus-months"];
    let last = 0;
    for (let m = 0; m <= 60; m++) {
      const i = order.indexOf(agingBandKeyFor(m) ?? "");
      assert.ok(i >= last, `month ${m}`);
      last = i;
    }
    assert.equal(agingBandKeyFor(-1), null);
  });
});
