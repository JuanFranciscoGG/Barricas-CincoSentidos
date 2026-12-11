// Pure tests (no database): normalization, year handling, alias matching and
// chapter composition. Run with `npm test`.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { identifyDesignation, normalizeDesignation, similarity, splitDesignation, type AliasLike } from "./match";
import { composeWineChapter, pickChapter, type Layer } from "./compose";
import { ALIASES, COOPERAGES, INVENTORY, MODELS } from "../../../prisma/barrel-library-data";

const NOW = new Date(2026, 11, 2);

// The researched aliases, keyed by labelKey; model / variant ids are their slugs.
const aliases: AliasLike[] = ALIASES.map((a) => ({
  id: a.labelKey,
  labelKey: a.labelKey,
  status: a.status,
  cooperageId: a.cooperage ?? null,
  modelId: a.model ?? null,
  variantId: a.variant ?? null,
}));
const cooperages = COOPERAGES.map((c) => ({ id: c.slug, matchTokens: c.matchTokens }));
const identify = (raw: string, al = aliases) => identifyDesignation(raw, al, cooperages, NOW);

describe("normalization", () => {
  it("unifies spacing, case, accents and the N° sign", () => {
    assert.equal(normalizeDesignation("  Nadalie perle bl.  fruité 22 "), "NADALIE PERLE BL FRUITE 22");
    assert.equal(normalizeDesignation("SAINT MARTIN B La N°3 2024"), "SAINT MARTIN B LA N3 2024");
    assert.equal(normalizeDesignation("SAINT MARTIN R La N° 3 2024"), "SAINT MARTIN R LA N3 2024");
    assert.equal(normalizeDesignation("François Frères TGMX"), "FRANCOIS FRERES TGMX");
  });

  it("reads a manufacture-year candidate only from the last token", () => {
    assert.deepEqual(splitDesignation("SM PREMIUN 19", NOW), { normalized: "SM PREMIUN 19", labelKey: "SM PREMIUN", year: 2019 });
    assert.equal(splitDesignation("SEGUIN M ELEMENT F1 2025", NOW).year, 2025);
    assert.equal(splitDesignation("SEGUIN M ELEMENT F1 2025", NOW).labelKey, "SEGUIN M ELEMENT F1");
  });

  it("never invents a year", () => {
    for (const raw of ["NADALIE ASSEMBLAGE LMT", "NADALIE PERLA BLANCHE", "ORION M BETA", "FRANCOIS FRERES TGMX"]) {
      assert.equal(splitDesignation(raw, NOW).year, null, raw);
    }
    // A lone number is the designation, not a year; an implausible future year is not read either.
    assert.equal(splitDesignation("19", NOW).year, null);
    assert.equal(splitDesignation("ORION 2031", NOW).year, null);
    assert.equal(splitDesignation("ORION 45", NOW).year, null);
  });
});

describe("identification of the real inventory", () => {
  it("covers every inventory line with a researched alias and keeps the original text", () => {
    assert.equal(INVENTORY.length, 82);
    for (const raw of INVENTORY) {
      const r = identify(raw);
      assert.ok(r.aliasId, `sin equivalencia: ${raw}`);
      assert.notEqual(r.status, "unidentified", raw);
      // The input is never mutated: normalization returns a new value.
      assert.equal(typeof raw, "string");
    }
  });

  it("links equivalent spellings to the same model while keeping their own years", () => {
    const a = identify("SM PREMIUN 19");
    const b = identify("SM PREMIUM 24");
    const c = identify("SEGUIN M PREMIUM RF TMLO 2025");
    assert.equal(a.modelId, "seguin-moreau-premium");
    assert.equal(b.modelId, a.modelId);
    assert.equal(c.modelId, a.modelId);
    assert.deepEqual([a.year, b.year, c.year], [2019, 2024, 2025]);
    assert.equal(identify("SM ICONE SINERGIE 22").modelId, identify("SM SYNERGIE ML 23").modelId);
    assert.equal(identify("NADALIE PERLA BLANCA 21").modelId, identify("NADALIE PERLA BLANCHE").modelId);
  });

  it("distinguishes models from variants", () => {
    const fruity = identify("NADALIE PERLE BL. FRUITE 22");
    const plain = identify("NADALIE PERLA BLANCA 21");
    assert.equal(fruity.modelId, "nadalie-perle-blanche");
    assert.equal(fruity.variantId, "nadalie-perle-blanche-fruite");
    assert.equal(fruity.status, "verified");
    // Same family, but the variant is unknown: partial, and no variant is invented.
    assert.equal(plain.modelId, "nadalie-perle-blanche");
    assert.equal(plain.variantId, null);
    assert.equal(plain.status, "partial");
    assert.equal(identify("NADALIE ASSEMBLAGE LMT").variantId, "nadalie-assemblage-lmt");
    assert.equal(identify("NADALIE ASAMBLAGE 21").variantId, null);
  });

  it("keeps cooperage-only identifications without a model", () => {
    for (const raw of ["GARBELLOTTO 22", "ORION 24", "ORION M BETA", "MERCUREY CLL 21", "NADALIE FO LMT 22", "FRANCOIS FRERES TGMX"]) {
      const r = identify(raw);
      assert.equal(r.status, "partial", raw);
      assert.ok(r.cooperageId, raw);
      assert.equal(r.modelId, null, raw);
    }
  });

  it("leaves ambiguous designations pending, without assigning anything", () => {
    for (const raw of ["FRAICHEUR 24", "MERCURY FRANCE 24"]) {
      const r = identify(raw);
      assert.equal(r.status, "pending", raw);
      assert.equal(r.cooperageId, null, raw);
      assert.equal(r.modelId, null, raw);
      assert.equal(r.variantId, null, raw);
    }
  });

  it("a pending model alias still shows the cooperage when its name is explicit", () => {
    // "CHOISE NOISET" is probably Cooper's Choice Noisette, but that stays a suggestion.
    const r = identify("NADALIE CHOISE NOISET 21");
    assert.equal(r.status, "partial");
    assert.equal(r.cooperageId, "nadalie");
    assert.equal(r.modelId, null);
    assert.equal(r.variantId, null);
  });
});

describe("designations without an approved alias", () => {
  it("only suggests by similarity, never assigns", () => {
    const r = identify("SM PREMIM 23");
    assert.equal(r.status, "pending");
    assert.equal(r.modelId, null);
    assert.equal(r.cooperageId, null);
    assert.ok(r.suggestions.some((s) => s.labelKey === "SM PREMIUM" || s.labelKey === "SM PREMIUN"));
  });

  it("recognises a cooperage by an unambiguous name token, without a model", () => {
    const r = identify("NADALIE NUEVO MODELO 26");
    assert.equal(r.status, "partial");
    assert.equal(r.cooperageId, "nadalie");
    assert.equal(r.modelId, null);
    assert.equal(r.year, 2026);
  });

  it("does not resolve the ambiguous abbreviation SM by itself", () => {
    const r = identify("SM DESCONOCIDA 23");
    assert.equal(r.cooperageId, null);
    assert.equal(r.modelId, null);
  });

  it("assigns nothing when two cooperages match", () => {
    const r = identify("ORION GARBELLOTTO 22");
    assert.equal(r.cooperageId, null);
    assert.equal(r.status, "pending");
  });

  it("reuses an equivalence as soon as it is approved", () => {
    const before = identify("SM ELEMENT XYZ 26");
    assert.equal(before.modelId, null);
    const approved = [...aliases, { id: "new", labelKey: "SM ELEMENT XYZ", status: "verified", cooperageId: "seguin-moreau", modelId: "seguin-moreau-element", variantId: null }];
    const after = identify("SM ELEMENT XYZ 26", approved);
    assert.equal(after.modelId, "seguin-moreau-element");
    assert.equal(after.year, 2026);
  });

  it("similarity is symmetric and bounded", () => {
    assert.equal(similarity("ABC", "ABC"), 1);
    assert.equal(similarity("", "ABC"), 0);
    assert.ok(Math.abs(similarity("SM PREMIUN", "SM PREMIUM") - similarity("SM PREMIUM", "SM PREMIUN")) < 1e-9);
  });
});

describe("research data integrity", () => {
  it("every alias points to existing slugs and consistent links", () => {
    const coops = new Set(COOPERAGES.map((c) => c.slug));
    const models = new Map(MODELS.map((m) => [m.slug, m]));
    for (const a of ALIASES) {
      if (a.cooperage) assert.ok(coops.has(a.cooperage), a.labelKey);
      if (a.model) assert.equal(models.get(a.model)?.cooperage, a.cooperage, a.labelKey);
      if (a.variant) assert.ok(models.get(a.model!)?.variants?.some((v) => v.slug === a.variant), a.labelKey);
      if (a.status === "verified") assert.ok(a.model, `verificado sin modelo: ${a.labelKey}`);
      assert.equal(splitDesignation(a.labelKey, NOW).year, null, `la clave no debe incluir año: ${a.labelKey}`);
    }
  });

  it("every published item cites at least one https source", () => {
    for (const c of COOPERAGES) assert.ok(c.sources.every((s) => s.url.startsWith("https://")) && c.sources.length > 0, c.slug);
    for (const m of MODELS) {
      assert.ok(m.sources.length > 0 && m.sources.every((s) => s.url.startsWith("https://")), m.slug);
      for (const v of m.variants ?? []) assert.ok(v.sources.length > 0, v.slug);
    }
  });
});

describe("chapter composition", () => {
  const ch = (chapter: string, body: string, status = "published") => ({ chapter, body, title: null, status });
  const layers: Layer[] = [
    { level: "variant", chapters: [ch("craft", "tueste de la variante")] },
    { level: "model", chapters: [ch("special", "modelo"), ch("wood", "madera del modelo", "draft")] },
    { level: "cooperage", chapters: [ch("origin", "origen"), ch("wood", "madera de la tonelería"), ch("craft", "oficio")] },
  ];

  it("prefers the most specific published text", () => {
    assert.equal(pickChapter("craft", layers), "tueste de la variante");
    assert.equal(pickChapter("special", layers), "modelo");
    assert.equal(pickChapter("origin", layers), "origen");
  });

  it("never shows drafts to customers, but the staff preview can", () => {
    assert.equal(pickChapter("wood", layers), "madera de la tonelería");
    assert.equal(pickChapter("wood", layers, true), "madera del modelo");
  });

  it("chapter 5 uses the real production and never promises a result", () => {
    const text = composeWineChapter(
      { variety: "Malbec", vintage: 2024, daysAging: 200, agingEnded: false, bottled: false, useNumber: 2 },
      { modelName: "ICÔNE Elegance", recommendedVarieties: null, recommendedWines: "Vinos tintos de alta gama", sensoryGoals: "Sabores ricos y redondos.", makerNote: null }
    ).join(" ");
    assert.match(text, /Malbec 2024 lleva 6 meses/);
    assert.doesNotMatch(text, /segundo vino|vino que esta barrica cría/); // no claims about the barrel's history
    assert.match(text, /no un resultado garantizado/);
    assert.doesNotMatch(text, /recomienda .* expresamente/);
  });

  it("mentions a maker recommendation only when the variety is listed", () => {
    const yes = composeWineChapter(
      { variety: "Sauvignon Blanc", vintage: null, daysAging: null, agingEnded: false, bottled: false, useNumber: null },
      { modelName: "Perle Blanche", recommendedVarieties: "sauvignon, chenin", recommendedWines: null, sensoryGoals: null, makerNote: null }
    ).join(" ");
    assert.match(yes, /recomienda Perle Blanche expresamente para Sauvignon Blanc/);
    const ended = composeWineChapter(
      { variety: "Malbec", vintage: 2022, daysAging: 400, agingEnded: true, bottled: true, useNumber: 1 },
      { modelName: null, recommendedVarieties: null, recommendedWines: null, sensoryGoals: null, makerNote: null }
    ).join(" ");
    assert.match(ended, /pasó 13 meses/);
    assert.doesNotMatch(ended, /primer vino/);
  });

  it("does not repeat the recommendation when the maker note already says it", () => {
    const text = composeWineChapter(
      { variety: "Malbec", vintage: 2024, daysAging: 30, agingEnded: false, bottled: false, useNumber: 1 },
      { modelName: "ICÔNE Elegance", recommendedVarieties: null, recommendedWines: "Vinos tintos de alta gama", sensoryGoals: null, makerNote: "Seguin Moreau pensó Elegance para vinos tintos de alta gama." }
    ).join(" ");
    assert.equal(text.match(/alta gama/g)?.length, 1);
  });
});
