// Run with: npm test   (own temporary schema on the Supabase database)
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createTestDatabase } from "@/lib/test-db";

process.env.SESSION_SECRET = "x".repeat(40);

type Svc = typeof import("./owners/service");
type Db = typeof import("@/lib/prisma");
let svc: Svc;
let prisma: Db["prisma"];
const staff = { type: "staff" as const, id: "staff-1", name: "Dirección" };
const key = () => randomBytes(12).toString("hex");

async function bottledBarrel(bottles: number) {
  const c = await prisma.customer.create({ data: { name: "C", email: `c${Math.random()}@t.local` } });
  const p = await prisma.wineProject.create({
    data: { customerId: c.id, name: "P", variety: "Malbec", barrels: { create: { number: `U-${Math.random().toString(36).slice(2, 8)}`, pinHash: "x" } } },
    include: { barrels: true },
  });
  await prisma.bottlingRecord.create({ data: { projectId: p.id, bottlingDate: new Date(), bottleCount: bottles } });
  return p.barrels[0];
}

let dropTestSchema: () => Promise<void>;
before(async () => {
  dropTestSchema = await createTestDatabase();
  svc = await import("./owners/service");
  prisma = (await import("@/lib/prisma")).prisma;
});
after(async () => {
  await prisma.$disconnect();
  await dropTestSchema();
});

describe("owners without a bottle limit", () => {
  it("can dedicate from the barrel's bottles, never touching bottles reserved for limited owners", async () => {
    const barrel = await bottledBarrel(3);
    const free = await svc.createOwner({ name: "Sin límite" }, staff);
    const limited = await svc.createOwner({ name: "Con límite" }, staff);
    await svc.assignOwner(free.id, barrel.id, {}, staff); // allocation 0 = no limit
    await svc.assignOwner(limited.id, barrel.id, { allocation: 1 }, staff);
    const auth = { barrelId: barrel.id, sessionVersion: 0 };

    let inv = await svc.getInventory(barrel.id);
    const f = inv.owners.find((o) => o.ownerId === free.id)!;
    assert.equal(f.unlimited, true);
    assert.equal(f.remaining, 2, "3 bottles minus 1 reserved for the limited owner");

    await svc.createGift(auth, { ownerId: free.id, recipientName: "Ana", idempotencyKey: key() });
    await svc.createGift(auth, { ownerId: free.id, recipientName: "Beto", idempotencyKey: key() });
    await assert.rejects(svc.createGift(auth, { ownerId: free.id, recipientName: "Caro", idempotencyKey: key() }), /botellas/);

    // The limited owner's reserved bottle is still there.
    await svc.createGift(auth, { ownerId: limited.id, recipientName: "Dani", idempotencyKey: key() });
    inv = await svc.getInventory(barrel.id);
    assert.equal(inv.giftedTotal, 3);
    assert.ok(inv.owners.every((o) => o.remaining === 0));
  });

  it("bottles can be promised while aging, and a limit can be set back to 0 (no limit) after gifting", async () => {
    const barrel = await bottledBarrel(5);
    await prisma.bottlingRecord.deleteMany({ where: { project: { barrels: { some: { id: barrel.id } } } } });
    const o = await svc.createOwner({ name: "Cliente" }, staff);
    await svc.assignOwner(o.id, barrel.id, {}, staff);
    await svc.createGift({ barrelId: barrel.id, sessionVersion: 0 }, { ownerId: o.id, recipientName: "X", idempotencyKey: key() });
    assert.equal((await svc.getInventory(barrel.id)).owners[0].remaining, svc.PRE_BOTTLING_CAP - 1);

    const b2 = await bottledBarrel(5);
    const a2 = await svc.assignOwner(o.id, b2.id, { allocation: 2 }, staff);
    await svc.createGift({ barrelId: b2.id, sessionVersion: 0 }, { ownerId: o.id, recipientName: "Y", idempotencyKey: key() });
    await svc.setAllocation(a2.id, 0, staff);
    const inv = await svc.getInventory(b2.id);
    assert.equal(inv.owners[0].remaining, 4);
  });
});
