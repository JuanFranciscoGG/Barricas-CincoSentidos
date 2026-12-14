// Run with: npm test   (own temporary schema on the Supabase database)
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "@/lib/test-db";

process.env.SESSION_SECRET = "x".repeat(40);

type Svc = typeof import("./owners/service");
type Crypto = typeof import("./owners/crypto");
type Db = typeof import("@/lib/prisma");
let svc: Svc;
let crypto: Crypto;
let prisma: Db["prisma"];
const staff = { type: "staff" as const, id: "staff-1", name: "Dirección" };

async function barrelWithOwner() {
  const c = await prisma.customer.create({ data: { name: "C", email: `c${Math.random()}@t.local` } });
  const p = await prisma.wineProject.create({
    data: { customerId: c.id, name: "P", variety: "Malbec", barrels: { create: { number: `R-${Math.random().toString(36).slice(2, 8)}` } } },
    include: { barrels: true },
  });
  const barrel = p.barrels[0];
  const owner = await prisma.owner.create({ data: { name: "Cliente" } });
  await prisma.barrelOwnership.create({ data: { barrelId: barrel.id, ownerId: owner.id } });
  return barrel;
}

let dropTestSchema: () => Promise<void>;
before(async () => {
  dropTestSchema = await createTestDatabase();
  svc = await import("./owners/service");
  crypto = await import("./owners/crypto");
  prisma = (await import("@/lib/prisma")).prisma;
});
after(async () => {
  await prisma.$disconnect();
  await dropTestSchema();
});

describe("PIN encryption", () => {
  it("round-trips, uses a fresh IV, and rejects tampering", () => {
    const a = crypto.encryptPin("246810");
    const b = crypto.encryptPin("246810");
    assert.notEqual(a, b);
    assert.ok(!a.includes("246810"));
    assert.equal(crypto.decryptPin(a), "246810");
    const parts = a.split(".");
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith("A") ? "BB" : "AA");
    assert.equal(crypto.decryptPin(parts.join(".")), null);
    assert.equal(crypto.decryptPin(null), null);
    assert.equal(crypto.decryptPin("garbage"), null);
  });
});

describe("Dirección can see the barrel PIN", () => {
  it("activation stores it, reveal returns it and audits each look-up, login still uses the hash", async () => {
    const barrel = await barrelWithOwner();
    assert.deepEqual(await svc.revealBarrelPin(barrel.id, staff), { configured: false });

    const { token } = await svc.issueBarrelToken(barrel.id, "activation", staff);
    await svc.redeemToken(token, "135790", "135790");
    const row = await prisma.barrel.findUniqueOrThrow({ where: { id: barrel.id } });
    assert.ok(row.pinHash && row.pinEncrypted && !row.pinEncrypted.includes("135790"));

    assert.deepEqual(await svc.revealBarrelPin(barrel.id, staff), { configured: true, available: true, pin: "135790" });
    assert.equal(await prisma.auditLog.count({ where: { action: "barrel.pin_viewed", targetId: barrel.id } }), 1);
    assert.equal(await crypto.comparePin("135790", row.pinHash!), true);
  });

  it("reset clears the visible PIN until the new one is chosen", async () => {
    const barrel = await barrelWithOwner();
    const first = await svc.issueBarrelToken(barrel.id, "activation", staff);
    await svc.redeemToken(first.token, "111222", "111222");
    const reset = await svc.issueBarrelToken(barrel.id, "reset", staff);
    assert.deepEqual(await svc.revealBarrelPin(barrel.id, staff), { configured: false });
    await svc.redeemToken(reset.token, "333444", "333444");
    assert.equal(((await svc.revealBarrelPin(barrel.id, staff)) as { pin: string }).pin, "333444");
  });

  it("a PIN set before this feature (hash only) is reported as not recoverable", async () => {
    const barrel = await barrelWithOwner();
    await prisma.barrel.update({ where: { id: barrel.id }, data: { pinHash: await crypto.hashPin("999000"), pinSetAt: new Date() } });
    assert.deepEqual(await svc.revealBarrelPin(barrel.id, staff), { configured: true, available: false });
  });
});
