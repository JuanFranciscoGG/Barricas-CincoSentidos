// Database tests for the barrel library: seeding, automatic identification of
// physical barrels and the customer-facing story. Each run works in its own
// throwaway schema (see src/lib/test-db.ts). Run with `npm test`.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase } from "@/lib/test-db";

process.env.SESSION_SECRET = "x".repeat(40);

type Db = typeof import("@/lib/prisma");
type Identify = typeof import("./identify");
type Story = typeof import("./story");
type Seed = typeof import("../../../prisma/barrel-library");
let prisma: Db["prisma"];
let identify: Identify;
let story: Story;
let seed: Seed;
let cleanup: () => Promise<void>;
let seq = 0;

const wine = (variety = "Malbec", useNumber: number | null = 1) => ({ variety, vintage: 2024, daysAging: 120, agingEnded: false, bottled: false, useNumber });

/** A barrel (with its first wine) carrying the given inventory designation. */
async function barrel(inventoryName: string | null, variety = "Malbec") {
  seq++;
  const c = await prisma.customer.create({ data: { name: `Cliente ${seq}`, email: `lib${seq}-${Math.random()}@t.local` } });
  const p = await prisma.wineProject.create({
    data: { customerId: c.id, name: `Vino ${seq}`, variety, vintage: 2024, startDate: new Date(2024, 3, 1), barrels: { create: { number: `L-${seq}-${Math.random().toString(36).slice(2, 7)}`, inventoryName } } },
    include: { barrels: true },
  });
  const b = p.barrels[0];
  await prisma.wineProject.update({ where: { id: p.id }, data: { barrelId: b.id } });
  await identify.identifyBarrel(b.id);
  return { barrel: (await prisma.barrel.findUniqueOrThrow({ where: { id: b.id } })), project: p, customer: c };
}

before(async () => {
  cleanup = await createTestDatabase();
  ({ prisma } = await import("@/lib/prisma"));
  identify = await import("./identify");
  story = await import("./story");
  seed = await import("../../../prisma/barrel-library");
  await seed.seedBarrelLibrary(prisma);
});

after(async () => {
  await prisma.$disconnect();
  await cleanup();
});

describe("seed", () => {
  it("loads the researched library and is idempotent without overwriting edits", async () => {
    const { ALIASES, COOPERAGES, MODELS } = await import("../../../prisma/barrel-library-data");
    assert.equal(await prisma.cooperage.count(), COOPERAGES.length);
    assert.equal(await prisma.barrelModel.count(), MODELS.length);
    assert.equal(await prisma.barrelAlias.count(), ALIASES.length);
    assert.equal(await prisma.barrelModel.count({ where: { sources: { none: {} } } }), 0);

    await prisma.cooperage.update({ where: { slug: "orion" }, data: { internalNotes: "editado por Dirección" } });
    const again = await seed.seedBarrelLibrary(prisma);
    assert.deepEqual(again, { cooperagesCreated: 0, modelsCreated: 0, variantsCreated: 0, aliasesCreated: 0 });
    assert.equal((await prisma.cooperage.findUniqueOrThrow({ where: { slug: "orion" } })).internalNotes, "editado por Dirección");
  });
});

describe("automatic identification of physical barrels", () => {
  it("links equivalent designations to one model, keeping each original text and year", async () => {
    const a = await barrel("SM PREMIUN 19");
    const b = await barrel("SM PREMIUN 19");
    const c = await barrel("SM PREMIUM 24");
    const premium = await prisma.barrelModel.findUniqueOrThrow({ where: { slug: "seguin-moreau-premium" } });
    for (const x of [a, b, c]) {
      assert.equal(x.barrel.barrelModelId, premium.id);
      assert.equal(x.barrel.identificationStatus, "verified");
    }
    // Same name, two physical barrels: both kept, nothing merged.
    assert.notEqual(a.barrel.id, b.barrel.id);
    assert.equal(a.barrel.inventoryName, "SM PREMIUN 19");
    assert.equal(c.barrel.inventoryName, "SM PREMIUM 24");
    assert.equal(a.barrel.manufactureYear, 2019);
    assert.equal(c.barrel.manufactureYear, 2024);
    assert.equal(a.barrel.manufactureYearConfirmed, false);
    assert.equal(await prisma.barrel.count({ where: { barrelModelId: premium.id } }), 3);
  });

  it("leaves the year empty when the designation has none", async () => {
    const x = await barrel("NADALIE ASSEMBLAGE LMT");
    assert.equal(x.barrel.manufactureYear, null);
    assert.equal(x.barrel.identificationStatus, "verified");
    assert.ok(x.barrel.barrelVariantId);
  });

  it("queues unknown designations for review and assigns nothing", async () => {
    const x = await barrel("SM MISTERIOSA 23");
    assert.equal(x.barrel.cooperageId, null);
    assert.equal(x.barrel.barrelModelId, null);
    const alias = await prisma.barrelAlias.findUnique({ where: { labelKey: "SM MISTERIOSA" } });
    assert.equal(alias?.status, "pending");
  });

  it("reuses an equivalence as soon as it is approved, and respects manual identifications", async () => {
    const auto = await barrel("FRAICHEUR 24");
    const manual = await barrel("FRAICHEUR 24");
    assert.equal(auto.barrel.identificationStatus, "pending");
    const orion = await prisma.cooperage.findUniqueOrThrow({ where: { slug: "orion" } });
    await prisma.barrel.update({ where: { id: manual.barrel.id }, data: { identificationSource: "manual", identificationStatus: "partial", cooperageId: orion.id } });

    await prisma.barrelAlias.update({ where: { labelKey: "FRAICHEUR" }, data: { status: "verified" } });
    await identify.reidentifyBarrels({ labelKey: "FRAICHEUR" });

    const fraicheur = await prisma.barrelModel.findUniqueOrThrow({ where: { slug: "seguin-moreau-fraicheur" } });
    assert.equal((await prisma.barrel.findUniqueOrThrow({ where: { id: auto.barrel.id } })).barrelModelId, fraicheur.id);
    const kept = await prisma.barrel.findUniqueOrThrow({ where: { id: manual.barrel.id } });
    assert.equal(kept.cooperageId, orion.id);
    assert.equal(kept.barrelModelId, null);
    // The original designation is never rewritten.
    assert.equal(kept.inventoryName, "FRAICHEUR 24");
  });
});

describe("customer story", () => {
  it("shows model and variant for a verified barrel, with sources and no internal notes", async () => {
    const x = await barrel("NADALIE PERLE BL. FRUITE 22", "Sauvignon Blanc");
    const s = await story.resolveBarrelStory(x.barrel.id, wine("Sauvignon Blanc"));
    assert.ok(s);
    assert.equal(s.cooperageName, "Tonnellerie Nadalié");
    assert.equal(s.modelName, "Perle Blanche");
    assert.equal(s.variantName, "Fruité");
    assert.deepEqual(s.chapters.map((c) => c.key), ["origin", "wood", "special", "wine"]);
    assert.deepEqual(s.chapters.map((c) => c.title.split(" · ")[0]), ["1", "2", "3", "4"]);
    assert.match(s.chapters.find((c) => c.key === "special")!.paragraphs.join(" "), /versión Fruité/);
    assert.equal("sources" in s, false); // sources stay staff-only
    const json = JSON.stringify(s);
    assert.doesNotMatch(json, /internalNotes|Discrepancia|discrepancia|confianza/);
    // Year from the inventory is only a candidate: hidden until confirmed.
    assert.equal(s.manufactureYear, null);
    await prisma.barrel.update({ where: { id: x.barrel.id }, data: { manufactureYearConfirmed: true } });
    assert.equal((await story.resolveBarrelStory(x.barrel.id, null))?.manufactureYear, 2022);
  });

  it("a partial identification shows only the cooperage", async () => {
    const x = await barrel("GARBELLOTTO 22");
    const s = await story.resolveBarrelStory(x.barrel.id, wine());
    assert.ok(s);
    assert.equal(s.cooperageName, "Garbellotto");
    assert.equal(s.modelName, null);
    assert.ok(!s.chapters.some((c) => c.key === "special"), "no «qué la hace especial» without a model");
    assert.ok(s.chapters.some((c) => c.key === "origin"));
  });

  it("a family identified without its variant never shows a variant", async () => {
    const x = await barrel("NADALIE PERLA BLANCA 21");
    const s = await story.resolveBarrelStory(x.barrel.id, null);
    assert.equal(s?.modelName, "Perle Blanche");
    assert.equal(s?.variantName, null);
  });

  it("pending or unidentified barrels show nothing", async () => {
    assert.equal(await story.resolveBarrelStory((await barrel("MERCURY FRANCE 24")).barrel.id, wine()), null);
    assert.equal(await story.resolveBarrelStory((await barrel(null)).barrel.id, wine()), null);
  });

  it("drafts and hidden content stay out of the customer view", async () => {
    const x = await barrel("RUSEAU PIANO 21");
    const piano = await prisma.barrelModel.findUniqueOrThrow({ where: { slug: "rousseau-piano" } });
    await prisma.barrelModel.update({ where: { id: piano.id }, data: { status: "draft" } });
    const s = await story.resolveBarrelStory(x.barrel.id, null);
    assert.equal(s?.modelName, null);
    assert.equal((await story.resolveBarrelStory(x.barrel.id, null, { includeDrafts: true }))?.modelName, "PIANO®");
    await prisma.cooperage.update({ where: { slug: "rousseau" }, data: { status: "hidden" } });
    assert.equal(await story.resolveBarrelStory(x.barrel.id, null, { includeDrafts: true }), null);
    await prisma.cooperage.update({ where: { slug: "rousseau" }, data: { status: "published" } });
    await prisma.barrelModel.update({ where: { id: piano.id }, data: { status: "published" } });
  });

  it("chapter 5 follows the active production while earlier wines are kept", async () => {
    const x = await barrel("SM ICONO ELEGANCE 19");
    const first = await story.resolveBarrelStory(x.barrel.id, wine("Malbec", await story.productionUseNumber(x.barrel.id, x.project.id)));
    assert.match(first!.chapters.at(-1)!.paragraphs.join(" "), /Malbec 2024/);
    assert.doesNotMatch(first!.chapters.at(-1)!.paragraphs.join(" "), /primer vino|vino que esta barrica cría/);

    const second = await prisma.wineProject.create({
      data: { customerId: x.customer.id, name: "Segundo", variety: "Cabernet Franc", vintage: 2025, startDate: new Date(2025, 4, 1), barrelId: x.barrel.id },
    });
    await prisma.barrel.update({ where: { id: x.barrel.id }, data: { projectId: second.id } });
    const now = await story.resolveBarrelStory(x.barrel.id, wine("Cabernet Franc", await story.productionUseNumber(x.barrel.id, second.id)));
    const text = now!.chapters.at(-1)!.paragraphs.join(" ");
    assert.match(text, /Cabernet Franc/);
    assert.doesNotMatch(text, /segundo vino|vino que esta barrica cría/);
    assert.doesNotMatch(text, /Malbec/);
    // The barrel knowledge itself did not change, and the first wine is still linked.
    assert.equal(now!.modelName, first!.modelName);
    assert.equal(await prisma.wineProject.count({ where: { barrelId: x.barrel.id } }), 2);
  });

  it("never exposes owners, even on a barrel with several owners", async () => {
    const x = await barrel("SAINT MARTIN B La N°3 2024");
    for (const name of ["Ana Clienta Secreta", "Bruno Cliente Secreto"]) {
      const o = await prisma.owner.create({ data: { name, email: `${name.split(" ")[0]}@privado.test` } });
      await prisma.barrelOwnership.create({ data: { barrelId: x.barrel.id, ownerId: o.id, allocation: 12 } });
    }
    const s = await story.resolveBarrelStory(x.barrel.id, wine());
    assert.equal(s?.modelName, "N°3");
    const json = JSON.stringify(s);
    assert.doesNotMatch(json, /Secret|privado\.test|allocation/);
  });
});
