// Run with: npm test
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { oakKeyFromText, toastKeyFromText } from "./wood";

describe("oak and toast from the barrel library", () => {
  it("reads the oak only when it is unambiguous", () => {
    assert.equal(oakKeyFromText("Roble francés"), "french-oak");
    assert.equal(oakKeyFromText("Roble sésil (Quercus petraea)", "Bosque de Allier (Francia)"), "french-oak");
    assert.equal(oakKeyFromText("Roble blanco americano", "Bosques Apalaches"), "american-oak");
    assert.equal(oakKeyFromText("Roble francés, americano o una combinación de ambos"), null);
    assert.equal(oakKeyFromText("Roble americano y roble francés"), null);
    assert.equal(oakKeyFromText(null, ""), null);
  });

  it("reads a single documented toast and ignores lists of options", () => {
    assert.equal(toastKeyFromText("MT"), "medium-toast");
    assert.equal(toastKeyFromText("LMT"), "medium-toast");
    assert.equal(toastKeyFromText("MT+"), "medium-plus-toast");
    assert.equal(toastKeyFromText("Tostado Long Medium Toast (LMT)"), "medium-toast");
    assert.equal(toastKeyFromText("LT, LT+, Noisette, MT, LMT, MT+, SHT, HT"), null);
    assert.equal(toastKeyFromText("Dos tostados: uno para blancos y otro para tintos"), null);
    assert.equal(toastKeyFromText("Tostado sutil (CLL)"), null);
    assert.equal(toastKeyFromText("Noisette"), null);
  });
});
