// Run with: npm test   (node's built-in runner + tsx, each test file in its own temporary schema on the Supabase database)
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "@/lib/test-db";

process.env.SESSION_SECRET = "x".repeat(40);

type Prod = typeof import("./productions");
type Edit = typeof import("./project-edit");
type Access = typeof import("./upload-access");
type Db = typeof import("@/lib/prisma");
let prod: Prod;
let edit: Edit;
let access: Access;
let prisma: Db["prisma"];
let staffId: string;
let seq = 0;

const d = (s: string) => {
  const [y, m, day] = s.split("-").map(Number);
  return new Date(y, m - 1, day);
};

/** A barrel with its first wine, a few records of every kind attached to that wine. */
async function barrelWithWine() {
  seq += 1;
  const c = await prisma.customer.create({ data: { name: `Cliente ${seq}`, email: `c${seq}-${Math.random()}@t.local` } });
  const type = await prisma.operationType.create({ data: { name: `Trasiego ${seq}-${Math.random()}` } });
  const p = await prisma.wineProject.create({
    data: {
      customerId: c.id,
      name: "Primer vino",
      variety: "Cabernet Sauvignon",
      vintage: 2024,
      alcohol: 13.8,
      volumeLiters: 225,
      startDate: d("2024-04-01"),
      status: "aging",
      notes: "NOTA INTERNA — no mostrar",
      barrels: { create: { number: `P-${seq}-${Math.random().toString(36).slice(2, 7)}`, toastLevel: "medium" } },
    },
    include: { barrels: true },
  });
  const barrel = p.barrels[0];
  await prisma.wineProject.update({ where: { id: p.id }, data: { barrelId: barrel.id } });
  const op = await prisma.operation.create({ data: { projectId: p.id, barrelId: barrel.id, operationTypeId: type.id, date: d("2024-06-01"), notes: "interno" } });
  await prisma.labControl.create({ data: { operationId: op.id, ph: 3.6 } });
  await prisma.mediaItem.create({ data: { projectId: p.id, url: `/uploads/vis-${seq}.jpg`, type: "photo", caption: "Visible", customerVisible: true } });
  await prisma.mediaItem.create({ data: { projectId: p.id, url: `/uploads/priv-${seq}.jpg`, type: "photo", caption: "Interna", customerVisible: false } });
  return { customer: c, project: p, barrel, type };
}

async function snapshot(projectId: string) {
  const p = await prisma.wineProject.findUniqueOrThrow({
    where: { id: projectId },
    include: { operations: { include: { labControl: true } }, media: true, bottling: true, stages: true, story: true },
  });
  return p;
}

/** Copy of `o` without the given keys. */
const omit = (o: object, ...keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

const newWine = (expectedCurrentId: string, extra: Record<string, string> = {}) => ({
  expectedCurrentId,
  confirm: "on",
  name: "Segundo vino",
  variety: "Malbec",
  vintage: "2025",
  startDate: "2025-05-10",
  previousAgingEndDate: "2025-03-31",
  ...extra,
});

let dropTestSchema: () => Promise<void>;
before(async () => {
  dropTestSchema = await createTestDatabase();
  prod = await import("./productions");
  edit = await import("./project-edit");
  access = await import("./upload-access");
  prisma = (await import("@/lib/prisma")).prisma;
  const u = await prisma.user.create({ data: { email: `staff-${Math.random()}@t.local`, passwordHash: "x", name: "Dirección", role: "owner_admin" } });
  staffId = u.id;
});
after(async () => {
  await prisma.$disconnect();
  await dropTestSchema();
});

describe("pure aging helpers", () => {
  it("keeps counting while aging and stops on the aging end date", () => {
    const start = d("2025-01-01");
    const running = prod.productionAging({ startDate: start, agingEndDate: null }, d("2025-07-01"));
    assert.equal(running.ended, false);
    assert.equal(running.months, 6);
    const ended = { startDate: start, agingEndDate: d("2025-04-01") };
    const a = prod.productionAging(ended, d("2026-11-27"));
    const b = prod.productionAging(ended, d("2030-01-01"));
    assert.equal(a.ended, true);
    assert.equal(a.months, 3);
    assert.deepEqual(a, b, "a finished wine never depends on today's date");
  });

  it("labels the final duration only from real dates", () => {
    assert.equal(prod.agingDurationLabel({ startDate: d("2025-01-01"), agingEndDate: d("2026-01-01") }), "12 meses de crianza");
    assert.equal(prod.agingDurationLabel({ startDate: d("2025-01-01"), agingEndDate: d("2025-02-01") }), "1 mes de crianza");
    assert.equal(prod.agingDurationLabel({ startDate: d("2025-01-01"), agingEndDate: d("2025-01-21") }), "20 días de crianza");
    assert.equal(prod.agingDurationLabel({ startDate: d("2025-01-01"), agingEndDate: null }), null);
    assert.equal(prod.agingDurationLabel({ startDate: null, agingEndDate: d("2025-01-21") }), null);
  });

  it("summarizes a previous wine with whatever exists and nothing else", () => {
    const full = prod.previousWineSummary({ startDate: d("2025-04-01"), agingEndDate: d("2026-04-01"), bottlingDate: d("2026-04-15"), bottleCount: 285 });
    assert.equal(full.line, "12 meses de crianza · 285 botellas");
    assert.match(full.bottled ?? "", /^Embotellado en abril de 2026$/);
    const empty = prod.previousWineSummary({ startDate: null, agingEndDate: null, bottlingDate: null, bottleCount: null });
    assert.deepEqual(empty, { line: null, bottled: null });
    const est = prod.previousWineSummary({ startDate: null, agingEndDate: null, bottlingDate: null, bottleCount: 280, bottleCountEstimated: true });
    assert.equal(est.line, "280 botellas estimadas");
    assert.equal(prod.wineLabel({ variety: "Malbec", vintage: 2025 }), "Malbec 2025");
    assert.equal(prod.wineLabel({ variety: "Malbec", vintage: null }), "Malbec");
  });
});

describe("first wine", () => {
  it("has no previous wines and the barrel token resolves to it", async () => {
    const { barrel, project } = await barrelWithWine();
    assert.deepEqual(await prod.listPreviousProductions(barrel.id, project.id), []);
    const resolved = await prod.resolveBarrelByToken(barrel.publicToken);
    assert.equal(resolved?.id, barrel.id);
    assert.equal(resolved?.project.id, project.id);
    // A per-wine token issued before productions existed still opens the same barrel.
    assert.equal((await prod.resolveBarrelByToken(project.publicToken))?.id, barrel.id);
    assert.equal(await prod.resolveBarrelByToken("short"), null);
    assert.equal(await prod.resolveBarrelByToken("x".repeat(30)), null);
  });
});

describe("starting a new production", () => {
  it("preserves every record of the previous wine and moves only the barrel's pointer", async () => {
    const { barrel, project } = await barrelWithWine();
    await prisma.bottlingRecord.create({ data: { projectId: project.id, bottlingDate: d("2025-04-20"), bottleCount: 290 } });
    const before = await snapshot(project.id);
    const barrelBefore = await prisma.barrel.findUniqueOrThrow({ where: { id: barrel.id } });

    const r = await prod.startNewProduction(barrel.id, newWine(project.id), { userId: staffId });

    const after = await snapshot(project.id);
    const { agingEndDate, ...restAfter } = after;
    const { agingEndDate: wasEnd, ...restBefore } = before;
    assert.equal(wasEnd, null);
    assert.deepEqual(agingEndDate, d("2025-03-31"));
    assert.deepEqual(restAfter, restBefore, "nothing else of the previous wine changed");

    const barrelAfter = await prisma.barrel.findUniqueOrThrow({ where: { id: barrel.id } });
    assert.equal(barrelAfter.projectId, r.projectId);
    assert.deepEqual(omit(barrelAfter, "projectId"), omit(barrelBefore, "projectId"), "barrel, token, PIN and characteristics untouched");

    const created = await prisma.wineProject.findUniqueOrThrow({ where: { id: r.projectId }, include: { operations: true, media: true, bottling: true, stages: true } });
    assert.equal(created.barrelId, barrel.id);
    assert.equal(created.customerId, project.customerId);
    assert.equal(created.variety, "Malbec");
    assert.deepEqual(created.startDate, d("2025-05-10"));
    assert.equal(created.agingEndDate, null);
    assert.equal(created.operations.length + created.media.length + created.bottling.length, 0, "the new wine starts with its own empty history");
    assert.equal(created.stages.length, 3);

    // Same NFC token, now showing the new wine; the old wine is in the history.
    const resolved = await prod.resolveBarrelByToken(barrel.publicToken);
    assert.equal(resolved?.project.id, r.projectId);
    assert.equal((await prod.resolveBarrelByToken(project.publicToken))?.project.id, r.projectId);
    const history = await prod.listPreviousProductions(barrel.id, r.projectId);
    assert.deepEqual(history.map((h) => h.id), [project.id]);
    assert.equal(history[0].label, "Cabernet Sauvignon 2024");
    assert.equal(history[0].bottleCount, 290);
    assert.equal(history[0].duration, "11 meses de crianza");

    const audit = await prisma.auditLog.findFirst({ where: { action: "production.started", targetId: barrel.id } });
    assert.ok(audit);
  });

  it("keeps an aging end date that was already recorded", async () => {
    const { barrel, project } = await barrelWithWine();
    await prisma.wineProject.update({ where: { id: project.id }, data: { agingEndDate: d("2025-02-28") } });
    await prod.startNewProduction(barrel.id, newWine(project.id, { previousAgingEndDate: "" }), { userId: staffId });
    assert.deepEqual((await prisma.wineProject.findUniqueOrThrow({ where: { id: project.id } })).agingEndDate, d("2025-02-28"));
  });

  it("refuses without explicit confirmation, without the previous end date, or with inconsistent dates", async () => {
    const { barrel, project } = await barrelWithWine();
    const count = () => prisma.wineProject.count({ where: { barrelId: barrel.id } });
    const n = await count();
    await assert.rejects(prod.startNewProduction(barrel.id, newWine(project.id, { confirm: "" }), { userId: staffId }), prod.ProductionError);
    await assert.rejects(prod.startNewProduction(barrel.id, newWine(project.id, { previousAgingEndDate: "" }), { userId: staffId }), /terminó la crianza/);
    await assert.rejects(prod.startNewProduction(barrel.id, newWine(project.id, { previousAgingEndDate: "2024-01-01" }), { userId: staffId }), /anterior a su inicio/);
    await assert.rejects(prod.startNewProduction(barrel.id, newWine(project.id, { startDate: "2025-03-01" }), { userId: staffId }), /antes de que el anterior/);
    await assert.rejects(prod.startNewProduction(barrel.id, newWine(project.id, { variety: "" }), { userId: staffId }), /variedad/);
    assert.equal(await count(), n, "no partial production left behind");
    assert.equal((await prisma.barrel.findUniqueOrThrow({ where: { id: barrel.id } })).projectId, project.id);
    assert.equal((await prisma.wineProject.findUniqueOrThrow({ where: { id: project.id } })).agingEndDate, null);
  });

  it("refuses a stale form (the current wine changed since it was opened)", async () => {
    const { barrel, project } = await barrelWithWine();
    await prod.startNewProduction(barrel.id, newWine(project.id), { userId: staffId });
    await assert.rejects(prod.startNewProduction(barrel.id, newWine(project.id), { userId: staffId }), /cambió/);
    assert.equal(await prisma.wineProject.count({ where: { barrelId: barrel.id } }), 2);
  });

  it("never lets two simultaneous requests create two current wines", async () => {
    const { barrel, project } = await barrelWithWine();
    const results = await Promise.allSettled([
      prod.startNewProduction(barrel.id, newWine(project.id, { name: "A" }), { userId: staffId }),
      prod.startNewProduction(barrel.id, newWine(project.id, { name: "B" }), { userId: staffId }),
      prod.startNewProduction(barrel.id, newWine(project.id, { name: "C" }), { userId: staffId }),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(results.filter((r) => r.status === "rejected").length, 2);
    // Exactly the original wine plus ONE new one; the barrel points at the winner.
    const wines = await prisma.wineProject.findMany({ where: { barrelId: barrel.id } });
    assert.equal(wines.length, 2);
    const winner = results.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<{ projectId: string }>;
    assert.equal((await prisma.barrel.findUniqueOrThrow({ where: { id: barrel.id } })).projectId, winner.value.projectId);
  });

  it("accumulates any number of wines, listed newest first, with no limit", async () => {
    const { barrel, project } = await barrelWithWine();
    let current = project.id;
    const years = [2025, 2026, 2027, 2028, 2029];
    for (const y of years) {
      const r = await prod.startNewProduction(
        barrel.id,
        newWine(current, { name: `Vino ${y}`, vintage: String(y), previousAgingEndDate: `${y}-03-01`, startDate: `${y}-04-01` }),
        { userId: staffId }
      );
      current = r.projectId;
    }
    const history = await prod.listPreviousProductions(barrel.id, current);
    assert.deepEqual(history.map((h) => h.vintage), [2028, 2027, 2026, 2025, 2024]);
    assert.ok(!history.some((h) => h.id === current), "the current wine is never in the history");
    const all = await prod.listBarrelProductions(barrel.id);
    assert.equal(all.length, 6);
    assert.equal(all.filter((p) => p.isCurrent).length, 1);
  });
});

describe("isolation and customer-safe data", () => {
  it("never mixes barrels and never exposes internal data", async () => {
    const a = await barrelWithWine();
    const b = await barrelWithWine();
    const ra = await prod.startNewProduction(a.barrel.id, newWine(a.project.id), { userId: staffId });

    // Barrel B sees nothing of barrel A.
    assert.deepEqual(await prod.listPreviousProductions(b.barrel.id, b.project.id), []);
    // Even passing A's wine as "current" on B shows nothing of A.
    assert.ok(!(await prod.listPreviousProductions(b.barrel.id, ra.projectId)).some((w) => w.id === a.project.id));
    // Admin URLs of barrel B cannot open a wine of barrel A.
    assert.equal(await prod.resolveAdminProduction(b.barrel.id, a.project.id), null);
    assert.deepEqual(await prod.resolveAdminProduction(a.barrel.id, a.project.id), { barrelId: a.barrel.id, projectId: a.project.id, isCurrent: false });
    assert.deepEqual(await prod.resolveAdminProduction(a.barrel.id, null), { barrelId: a.barrel.id, projectId: ra.projectId, isCurrent: true });

    const [prev] = await prod.listPreviousProductions(a.barrel.id, ra.projectId);
    assert.ok(!("notes" in prev), "internal notes are never selected");
    assert.deepEqual(prev.photos.map((p) => p.caption), ["Visible"], "staff-only photos excluded");
    assert.ok(!JSON.stringify(prev).includes("NOTA INTERNA"));
  });

  it("keeps a previous wine's visible photos reachable for its own barrel only", async () => {
    const a = await barrelWithWine();
    const b = await barrelWithWine();
    const name = `vis-${seq - 1}.jpg`; // barrel A's visible photo
    await prod.startNewProduction(a.barrel.id, newWine(a.project.id), { userId: staffId });
    assert.deepEqual(await access.barrelIdsAllowedForUpload(name), [a.barrel.id]);
    assert.ok(!(await access.barrelIdsAllowedForUpload(name)).includes(b.barrel.id));
    assert.deepEqual(await access.barrelIdsAllowedForUpload(`priv-${seq - 1}.jpg`), []);
  });
});

describe("completing and correcting wines", () => {
  const form = (over: Record<string, string> = {}) => ({
    name: "Primer vino",
    variety: "Cabernet Sauvignon",
    vintage: "2024",
    vineyard: "",
    volumeLiters: "225",
    alcohol: "13.8",
    startDate: "2024-04-01",
    agingEndDate: "",
    estimatedAgingMonths: "",
    status: "aging",
    originKnowledgeKey: "",
    varietyKnowledgeKey: "",
    notes: "",
    closingNote: "",
    ...over,
  });

  it("records the aging end (counter stops) without requiring bottling", async () => {
    const { project } = await barrelWithWine();
    await edit.updateProject(project.id, form({ agingEndDate: "2025-04-01", closingNote: "Un vino amplio." }));
    const p = await prisma.wineProject.findUniqueOrThrow({ where: { id: project.id }, include: { bottling: true } });
    assert.deepEqual(p.agingEndDate, d("2025-04-01"));
    assert.equal(p.closingNote, "Un vino amplio.");
    assert.equal(p.bottling.length, 0);
    await assert.rejects(edit.updateProject(project.id, form({ agingEndDate: "2024-01-01" })), /anterior al llenado/);
  });

  it("lets staff complete a previous wine later without touching the current one", async () => {
    const { barrel, project } = await barrelWithWine();
    const r = await prod.startNewProduction(barrel.id, newWine(project.id), { userId: staffId });
    const currentBefore = await snapshot(r.projectId);

    // Bottling and final notes recorded after the next wine already started.
    await prisma.bottlingRecord.create({ data: { projectId: project.id, bottlingDate: d("2025-06-01"), bottleCount: 280 } });
    await edit.updateProject(project.id, form({ agingEndDate: "2025-03-30", closingNote: "Nota final." }));

    assert.deepEqual(await snapshot(r.projectId), currentBefore);
    const [prev] = await prod.listPreviousProductions(barrel.id, r.projectId);
    assert.equal(prev.bottleCount, 280);
    assert.equal(prev.closingNote, "Nota final.");
    assert.deepEqual(prev.agingEndDate, d("2025-03-30"));
    // A previous wine's end date can be corrected but not erased.
    await assert.rejects(edit.updateProject(project.id, form({ agingEndDate: "" })), /necesita su fecha de fin/);
    // The current wine may still have it blank.
    await edit.updateProject(r.projectId, form({ name: "Segundo vino", variety: "Malbec", startDate: "2025-05-10" }));
  });

  it("legacy edit forms without the new fields leave them untouched", async () => {
    const { project } = await barrelWithWine();
    await prisma.wineProject.update({ where: { id: project.id }, data: { agingEndDate: d("2025-01-01"), closingNote: "x" } });
    await edit.updateProject(project.id, omit(form(), "agingEndDate", "closingNote") as Record<string, string>);
    const p = await prisma.wineProject.findUniqueOrThrow({ where: { id: project.id } });
    assert.deepEqual(p.agingEndDate, d("2025-01-01"));
    assert.equal(p.closingNote, "x");
  });
});
