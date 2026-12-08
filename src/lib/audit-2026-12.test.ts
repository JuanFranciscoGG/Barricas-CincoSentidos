// Regression tests for the 2026-12 security audit (pure functions: no database).
// Run with: npm test
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { passwordFingerprint, sessionMatchesPassword, STAFF_SESSION_TTL_SEC } from "./staff-session-check";
import { detectImageType } from "./image-type";

const SECRET = "s".repeat(40);

describe("AUTH-01 staff session bound to the password", () => {
  it("accepts the fingerprint of the current password hash", () => {
    const fp = passwordFingerprint("$2b$10$currenthash", SECRET);
    assert.equal(sessionMatchesPassword(fp, "$2b$10$currenthash", SECRET), true);
  });
  it("rejects it after the password changes or the login is disabled (hash replaced)", () => {
    const fp = passwordFingerprint("$2b$10$oldhash", SECRET);
    assert.equal(sessionMatchesPassword(fp, "$2b$10$newhash", SECRET), false);
  });
  it("rejects sessions without a fingerprint (opened before the fix) and forged values", () => {
    assert.equal(sessionMatchesPassword(undefined, "$2b$10$x", SECRET), false);
    assert.equal(sessionMatchesPassword("", "$2b$10$x", SECRET), false);
    assert.equal(sessionMatchesPassword("A".repeat(22), "$2b$10$x", SECRET), false);
  });
  it("depends on the server secret and does not reveal the hash", () => {
    const a = passwordFingerprint("$2b$10$h", SECRET);
    assert.notEqual(a, passwordFingerprint("$2b$10$h", "t".repeat(40)));
    assert.ok(!a.includes("$2b$"));
  });
  it("refuses to run with a short secret", () => {
    assert.throws(() => passwordFingerprint("h", "short"));
  });
  it("staff sessions last at most 12 hours", () => {
    assert.equal(STAFF_SESSION_TTL_SEC, 43200);
  });
});

describe("UPL-01 photo uploads are typed by content", () => {
  const pad = (head: number[]) => new Uint8Array([...head, ...new Array(16).fill(0)]);
  it("recognises real image signatures", () => {
    assert.equal(detectImageType(pad([0xff, 0xd8, 0xff, 0xe0])), "jpg");
    assert.equal(detectImageType(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "png");
    assert.equal(detectImageType(pad([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])), "webp");
    assert.equal(detectImageType(pad([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])), "gif");
  });
  it("rejects HTML, SVG, scripts, PDFs and empty files whatever their name", () => {
    const enc = new TextEncoder();
    assert.equal(detectImageType(enc.encode("<html><script>alert(1)</script></html>")), null);
    assert.equal(detectImageType(enc.encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')), null);
    assert.equal(detectImageType(enc.encode("%PDF-1.7 ......")), null);
    assert.equal(detectImageType(new Uint8Array()), null);
  });
});
