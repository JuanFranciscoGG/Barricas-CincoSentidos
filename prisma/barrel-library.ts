// Seeds the barrel library from prisma/barrel-library-data.ts.
//
// Create-if-missing only: a cooperage, model, variant or alias that already
// exists (by slug / labelKey) is left exactly as the admin last edited it, and
// its sources and chapters are not re-added. Safe to re-run. Publication rule:
// content is published only when the research marked it publishable AND it has
// at least one official source; everything else starts as a draft.
//
//   npm run db:library    (also runs as part of `npm run db:seed`)
import type { PrismaClient } from "../src/generated/prisma/client";
import { ALIASES, COOPERAGES, MODELS, VERIFIED_ON, type ChapterSeed, type SourceSeed } from "./barrel-library-data";
import { CHAPTER_KEYS } from "../src/lib/barrel-library/status";

type Db = Pick<PrismaClient, "cooperage" | "barrelModel" | "barrelModelVariant" | "barrelAlias" | "knowledgeSource" | "barrelKnowledgeChapter">;

const verifiedAt = new Date(`${VERIFIED_ON}T12:00:00Z`);

function publishable(publish: boolean, sources: SourceSeed[]) {
  return publish && sources.some((s) => s.kind === "official");
}

function sourceRows(sources: SourceSeed[]) {
  return sources.map((s) => ({ ...s, accessedAt: verifiedAt }));
}

function chapterRows(chapters: ChapterSeed | undefined, status: string) {
  if (!chapters) return [];
  return CHAPTER_KEYS.flatMap((key) => {
    const body = chapters[key];
    return body ? [{ chapter: key, body, status }] : [];
  });
}

export interface SeedSummary {
  cooperagesCreated: number;
  modelsCreated: number;
  variantsCreated: number;
  aliasesCreated: number;
}

export async function seedBarrelLibrary(db: Db): Promise<SeedSummary> {
  const summary: SeedSummary = { cooperagesCreated: 0, modelsCreated: 0, variantsCreated: 0, aliasesCreated: 0 };
  const cooperageIds = new Map<string, string>();
  const modelIds = new Map<string, string>();
  const variantIds = new Map<string, string>();

  for (const c of COOPERAGES) {
    const existing = await db.cooperage.findUnique({ where: { slug: c.slug }, select: { id: true } });
    if (existing) {
      cooperageIds.set(c.slug, existing.id);
      continue;
    }
    const status = publishable(c.publish, c.sources) ? "published" : "draft";
    const { chapters, sources, publish: _publish, ...fields } = c;
    void _publish;
    const created = await db.cooperage.create({
      data: {
        ...fields,
        status,
        verifiedAt,
        sources: { create: sourceRows(sources) },
        chapters: { create: chapterRows(chapters, status) },
      },
    });
    cooperageIds.set(c.slug, created.id);
    summary.cooperagesCreated++;
  }

  // Families first, so members can point at them.
  const ordered = [...MODELS].sort((a, b) => Number(b.kind === "family") - Number(a.kind === "family"));
  for (const m of ordered) {
    const cooperageId = cooperageIds.get(m.cooperage);
    if (!cooperageId) throw new Error(`Modelo ${m.slug}: tonelería desconocida ${m.cooperage}`);
    let modelId: string;
    const existing = await db.barrelModel.findUnique({ where: { slug: m.slug }, select: { id: true } });
    if (existing) {
      modelId = existing.id;
    } else {
      const status = publishable(m.publish, m.sources) ? "published" : "draft";
      const { chapters, sources, variants: _v, publish: _p, cooperage: _c, family, ...fields } = m;
      void _v;
      void _p;
      void _c;
      const created = await db.barrelModel.create({
        data: {
          ...fields,
          kind: m.kind ?? "model",
          cooperageId,
          familyId: family ? (modelIds.get(family) ?? null) : null,
          status,
          verifiedAt,
          sources: { create: sourceRows(sources) },
          chapters: { create: chapterRows(chapters, status) },
        },
      });
      modelId = created.id;
      summary.modelsCreated++;
    }
    modelIds.set(m.slug, modelId);

    for (const v of m.variants ?? []) {
      const ex = await db.barrelModelVariant.findUnique({ where: { slug: v.slug }, select: { id: true } });
      if (ex) {
        variantIds.set(v.slug, ex.id);
        continue;
      }
      const status = publishable(v.publish, v.sources) ? "published" : "draft";
      const created = await db.barrelModelVariant.create({
        data: {
          slug: v.slug,
          modelId,
          name: v.name,
          toastCode: v.toastCode,
          description: v.description,
          internalNotes: v.internalNotes,
          status,
          verifiedAt,
          sources: { create: sourceRows(v.sources) },
          chapters: { create: chapterRows(v.chapters, status) },
        },
      });
      variantIds.set(v.slug, created.id);
      summary.variantsCreated++;
    }
  }

  for (const a of ALIASES) {
    const existing = await db.barrelAlias.findUnique({ where: { labelKey: a.labelKey }, select: { id: true } });
    if (existing) continue;
    const approved = a.status === "verified" || a.status === "partial";
    await db.barrelAlias.create({
      data: {
        labelKey: a.labelKey,
        example: a.examples.join(" · "),
        cooperageId: a.cooperage ? cooperageIds.get(a.cooperage) : null,
        modelId: a.model ? modelIds.get(a.model) : null,
        variantId: a.variant ? variantIds.get(a.variant) : null,
        status: a.status,
        codesNote: a.codesNote,
        internalNotes: a.internalNotes,
        // Approved during the documentary research; staff can revise it any time.
        approvedAt: approved ? verifiedAt : null,
      },
    });
    summary.aliasesCreated++;
  }

  return summary;
}

// Stand-alone run: `npm run db:library`.
if (process.argv[1]?.replace(/\\/g, "/").endsWith("prisma/barrel-library.ts")) {
  (async () => {
    await import("dotenv/config");
    const { prisma } = await import("../src/lib/prisma");
    const s = await seedBarrelLibrary(prisma);
    console.log(`Biblioteca de barricas: ${s.cooperagesCreated} tonelerías, ${s.modelsCreated} modelos, ${s.variantsCreated} variantes y ${s.aliasesCreated} equivalencias nuevas.`);
    process.exit(0);
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
