// Run with: npm test
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formErrorMessage, guardForm } from "./form-state";
import { formatDateTime } from "./dates";

describe("form errors", () => {
  it("shows staff-written validation messages and maps duplicates", () => {
    assert.equal(formErrorMessage(new Error("Elegí el cliente de la barrica.")), "Elegí el cliente de la barrica.");
    const dup = Object.assign(new Error("Unique constraint failed on the constraint: `Barrel_number_key`"), { code: "P2002" });
    assert.equal(formErrorMessage(dup), "Ya existe una barrica con ese número.");
    assert.equal(formErrorMessage(new TypeError("x is undefined")), "No se pudo guardar. Probá de nuevo.");
  });

  it("guardForm turns a throw into a FormState", async () => {
    assert.deepEqual(await guardForm(async () => { throw new Error("Falta el nombre."); }), { error: "Falta el nombre." });
    assert.deepEqual(await guardForm(async () => ({ notice: "Listo." })), { notice: "Listo." });
  });

  it("formats times with a 24-hour clock in Argentina time", () => {
    assert.equal(formatDateTime(new Date("2026-12-11T20:17:42Z")), "11/12/2026, 17:17");
  });
});
