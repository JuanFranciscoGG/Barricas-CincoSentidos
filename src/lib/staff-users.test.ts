// Run with: npm test   (own temporary schema on the Supabase database)
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { createTestDatabase } from "@/lib/test-db";

process.env.SESSION_SECRET = "x".repeat(40);

type Svc = typeof import("./staff-users");
type Db = typeof import("@/lib/prisma");
type Check = typeof import("./staff-session-check");
let svc: Svc;
let prisma: Db["prisma"];
let check: Check;

const PW = "una frase larga de prueba";
const login = () => `u${Math.random().toString(36).slice(2, 10)}`;

let dropTestSchema: () => Promise<void>;
before(async () => {
  dropTestSchema = await createTestDatabase();
  svc = await import("./staff-users");
  prisma = (await import("@/lib/prisma")).prisma;
  check = await import("./staff-session-check");
});
after(async () => {
  await prisma.$disconnect();
  await dropTestSchema();
});

async function admin() {
  const u = await svc.createStaffUser({ login: login(), name: "Admin", role: "owner_admin", password: PW }, { type: "system" });
  return { type: "staff" as const, id: u.id, name: "Admin" };
}

describe("creating staff users", () => {
  it("stores only a bcrypt hash, normalizes the login and never audits the password", async () => {
    const a = await admin();
    const u = await svc.createStaffUser({ login: "  Ana.Bodega@Cinco.test ", name: " Ana  Pérez ", role: "enologo", password: PW }, a);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    assert.equal(row.email, "ana.bodega@cinco.test");
    assert.equal(row.name, "Ana Pérez");
    assert.equal(row.role, "enologo");
    assert.notEqual(row.passwordHash, PW);
    assert.ok(await bcrypt.compare(PW, row.passwordHash));
    const logs = await prisma.auditLog.findMany({ where: { targetId: u.id } });
    assert.ok(logs.length > 0);
    assert.ok(logs.every((l) => !JSON.stringify(l).includes(PW)));
  });

  it("rejects weak passwords, bad logins, unknown roles and duplicates", async () => {
    const a = await admin();
    const base = { login: login(), name: "X Y", role: "enologo", password: PW };
    await assert.rejects(svc.createStaffUser({ ...base, password: "corta" }, a), /al menos 12/);
    await assert.rejects(svc.createStaffUser({ ...base, password: "aaaaaaaaaaaaaa" }, a), /repetido/);
    await assert.rejects(svc.createStaffUser({ ...base, password: `${base.login}-secreta-123` }, a), /no puede contener/);
    await assert.rejects(svc.createStaffUser({ ...base, password: "x".repeat(40) + "ñ".repeat(20) }, a), /demasiado larga/);
    await assert.rejects(svc.createStaffUser({ ...base, login: "con espacio" }, a), /solo puede tener/);
    await assert.rejects(svc.createStaffUser({ ...base, role: "customer" }, a), /puesto válido/);
    await assert.rejects(svc.createStaffUser({ ...base, role: "comercial" }, a), /puesto válido/);
    await svc.createStaffUser(base, a);
    await assert.rejects(svc.createStaffUser({ ...base, login: base.login.toUpperCase() }, a), /Ya existe/);
  });

  it("never takes over a customer login", async () => {
    const a = await admin();
    const c = await prisma.customer.create({ data: { name: "C", email: `c${Math.random()}@t.local` } });
    const l = login();
    await prisma.user.create({ data: { email: l, name: "Cliente", role: "customer", customerId: c.id, passwordHash: "x" } });
    await assert.rejects(svc.createStaffUser({ login: l, name: "Intruso", role: "owner_admin", password: PW }, a), /Ya existe/);
    const u = await prisma.user.findUniqueOrThrow({ where: { email: l } });
    await assert.rejects(svc.setStaffPassword(u.id, PW, a), /No existe ese usuario del equipo/);
  });
});

describe("blocking, roles and lockout protection", () => {
  it("blocking ends sessions and the login can no longer match; a new password unblocks it", async () => {
    const a = await admin();
    const u = await svc.createStaffUser({ login: login(), name: "Beto", role: "enologo", password: PW }, a);
    const before = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    const fp = check.passwordFingerprint(before.passwordHash);
    await svc.disableStaffUser(u.id, a);
    const blocked = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    assert.equal(check.sessionMatchesPassword(fp, blocked.passwordHash), false);
    assert.equal(await bcrypt.compare(PW, blocked.passwordHash), false);
    assert.equal((await svc.listStaffUsers()).find((x) => x.id === u.id)?.disabled, true);
    await assert.rejects(svc.disableStaffUser(u.id, a), /ya está bloqueado/);
    await svc.setStaffPassword(u.id, "otra frase larga distinta", a);
    assert.equal((await svc.listStaffUsers()).find((x) => x.id === u.id)?.disabled, false);
  });

  it("nobody can block or demote themself, and one active Administrador always remains", async () => {
    await prisma.user.updateMany({ where: { role: "owner_admin" }, data: { role: "enologo" } }); // start from no admins
    const a = await admin();
    await assert.rejects(svc.disableStaffUser(a.id, a), /tu propio usuario/);
    await assert.rejects(svc.updateStaffUser(a.id, { name: "Admin", role: "enologo" }, a), /vos mismo/);
    const b = await svc.createStaffUser({ login: login(), name: "Segunda", role: "owner_admin", password: PW }, a);
    const bActor = { type: "staff" as const, id: b.id, name: "Segunda" };
    await svc.disableStaffUser(a.id, bActor); // two admins: blocking one is fine
    // a is blocked, so b is the only ACTIVE Administrador: it cannot be demoted or blocked.
    await assert.rejects(svc.updateStaffUser(b.id, { name: "Segunda", role: "enologo" }, { type: "system" }), /al menos un Administrador/);
    const c = await svc.createStaffUser({ login: login(), name: "Tercera", role: "enologo", password: PW }, bActor);
    await assert.rejects(svc.disableStaffUser(b.id, { type: "staff", id: c.id, name: "Tercera" }), /al menos un Administrador/);
  });

  it("a role change is stored and only the two jobs are assignable", async () => {
    const a = await admin();
    const u = await svc.createStaffUser({ login: login(), name: "Caro", role: "enologo", password: PW }, a);
    await svc.updateStaffUser(u.id, { name: "Caro Ruiz", role: "owner_admin" }, a);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    assert.equal(row.role, "owner_admin");
    assert.equal(row.name, "Caro Ruiz");
    await assert.rejects(svc.updateStaffUser(u.id, { name: "Caro", role: "customer" }, a), /puesto válido/);
  });
});

describe("changing your own password", () => {
  it("needs the current password, is rate limited and ends other sessions", async () => {
    const a = await admin();
    const u = await svc.createStaffUser({ login: login(), name: "Dani", role: "enologo", password: PW }, a);
    const oldHash = (await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).passwordHash;
    await assert.rejects(svc.changeOwnPassword(u.id, "incorrecta", "frase nueva bien larga"), /actual no es correcta/);
    await assert.rejects(svc.changeOwnPassword(u.id, PW, PW), /distinta/);
    const newHash = await svc.changeOwnPassword(u.id, PW, "frase nueva bien larga");
    assert.equal(check.sessionMatchesPassword(check.passwordFingerprint(oldHash), newHash), false);
    // One failure above + 4 here = 5 within the window: the next try is locked even with the right password.
    for (let i = 0; i < 4; i++) await assert.rejects(svc.changeOwnPassword(u.id, "mal", "otra frase nueva larga"), /actual no es correcta/);
    await assert.rejects(svc.changeOwnPassword(u.id, "frase nueva bien larga", "otra frase nueva larga"), /Demasiados intentos/);
  });
});
