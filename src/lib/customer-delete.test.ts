// DATA-01 regression (audit 2026-12). Own throwaway schema; never touches `public`.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "@/lib/test-db";

process.env.SESSION_SECRET = "x".repeat(40);

let prisma: typeof import("@/lib/prisma")["prisma"];
let del: typeof import("./customer-delete");
let cleanup: () => Promise<void>;
const admin = { type: "staff" as const, id: "admin-1", name: "Dirección" };

before(async () => {
  cleanup = await createTestDatabase();
  prisma = (await import("@/lib/prisma")).prisma;
  del = await import("./customer-delete");
});
after(async () => {
  await prisma.$disconnect();
  await cleanup();
});

describe("DATA-01 customer deletion keeps history", () => {
  it("refuses to delete a customer with wines, and nothing is removed", async () => {
    const c = await prisma.customer.create({ data: { name: "Con historia", email: "h@test.local" } });
    const p = await prisma.wineProject.create({ data: { customerId: c.id, name: "Malbec", variety: "Malbec", barrels: { create: { number: "D-1" } } }, include: { barrels: true } });
    await assert.rejects(del.deleteCustomerIfUnused(c.id, admin), del.CustomerDeleteError);
    assert.equal(await prisma.customer.count({ where: { id: c.id } }), 1);
    assert.equal(await prisma.wineProject.count({ where: { customerId: c.id } }), 1);
    assert.equal(await prisma.barrel.count({ where: { projectId: p.id } }), 1);
  });

  it("deletes a customer created by mistake (no wines) and audit-logs it", async () => {
    const c = await prisma.customer.create({ data: { name: "Error de carga", email: "e@test.local" } });
    await del.deleteCustomerIfUnused(c.id, admin);
    assert.equal(await prisma.customer.count({ where: { id: c.id } }), 0);
    assert.equal(await prisma.auditLog.count({ where: { action: "customer.deleted", targetId: c.id, actorId: "admin-1" } }), 1);
  });

  it("a missing id is a clear error, not a crash", async () => {
    await assert.rejects(del.deleteCustomerIfUnused("", admin), /Cliente inválido/);
    await assert.rejects(del.deleteCustomerIfUnused("nope", admin), /ya no existe/);
  });
});
