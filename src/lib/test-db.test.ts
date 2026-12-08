// Run with: npm test — pure checks of the test-schema naming used by the self-cleaning sweep.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isStaleTestSchema, newTestSchemaName, STALE_AFTER_MS, TEST_SCHEMA } from "./test-db";

describe("test schema cleanup rules", () => {
  it("names new schemas test_<unix seconds>_<8 hex>", () => {
    const n = newTestSchemaName(Date.UTC(2026, 11, 8));
    assert.match(n, TEST_SCHEMA);
    assert.ok(n.startsWith(`test_${Date.UTC(2026, 11, 8) / 1000}_`));
  });

  it("only treats old, exactly-named test schemas as stale", () => {
    const now = Date.now();
    const old = newTestSchemaName(now - STALE_AFTER_MS - 1000);
    const fresh = newTestSchemaName(now - 60_000);
    assert.equal(isStaleTestSchema(old, now), true);
    assert.equal(isStaleTestSchema(fresh, now), false, "a run in progress is never swept");
    for (const n of ["public", "auth", "storage", "audit_e2e", "preview_fin", "test_abcdef123456", "test_1765000000_abc", `${old}x`, `x${old}`, "test_1765000000_ABCDEF12"]) {
      assert.equal(isStaleTestSchema(n, now + 10 * STALE_AFTER_MS), false, n);
    }
  });
});
