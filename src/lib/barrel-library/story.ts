import { prisma } from "@/lib/prisma";
import { composeWineChapter, pickChapter, type Layer, type WineContext } from "./compose";
import { CHAPTER_LABELS, type ChapterKey } from "./status";

export interface StoryChapter {
  key: ChapterKey;
  title: string;
  paragraphs: string[];
  /** Chapter 5 is about the current wine, not the barrel itself. */
  perProduction?: boolean;
}

export interface TechRow {
  label: string;
  value: string;
}

export interface StorySource {
  title: string;
  url: string;
  publisher: string | null;
  secondary: boolean;
}

/** Everything the customer section needs — and nothing internal (no notes, no confidence levels). */
export interface BarrelStory {
  cooperageName: string;
  cooperageLocation: string | null;
  cooperageWebsite: string | null;
  modelName: string | null;
  familyName: string | null;
  variantName: string | null;
  /** Only when staff confirmed it. */
  manufactureYear: number | null;
  chapters: StoryChapter[];
  technical: TechRow[];
  sources: StorySource[];
}

const VISIBLE_IDENTIFICATION = ["verified", "partial"];

const split = (body: string) => body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

/**
 * The barrel's story as the customer may see it. Publication rules:
 *   • identification must be "verified" or "partial" (pending / unidentified → nothing);
 *   • the cooperage must be published, or nothing is shown;
 *   • the model (and its family) only when linked and published;
 *   • the variant only when the identification is fully verified and it is published.
 * `includeDrafts` is for the staff preview only: it also shows drafts (never "hidden").
 */
export async function resolveBarrelStory(
  barrelId: string,
  wine: WineContext | null,
  opts: { includeDrafts?: boolean } = {}
): Promise<BarrelStory | null> {
  const includeDrafts = Boolean(opts.includeDrafts);
  const visible = (status: string) => (includeDrafts ? status !== "hidden" : status === "published");
  const withContent = { chapters: true, sources: true } as const;

  const barrel = await prisma.barrel.findUnique({
    where: { id: barrelId },
    select: {
      identificationStatus: true,
      manufactureYear: true,
      manufactureYearConfirmed: true,
      cooperage: { include: withContent },
      barrelModel: { include: { ...withContent, family: { include: withContent } } },
      barrelVariant: { include: withContent },
    },
  });
  if (!barrel?.cooperage || !VISIBLE_IDENTIFICATION.includes(barrel.identificationStatus)) return null;
  const cooperage = barrel.cooperage;
  if (!visible(cooperage.status)) return null;

  const model = barrel.barrelModel && barrel.barrelModel.cooperageId === cooperage.id && visible(barrel.barrelModel.status) ? barrel.barrelModel : null;
  const family = model?.family && visible(model.family.status) ? model.family : null;
  const variant =
    model && barrel.identificationStatus === "verified" && barrel.barrelVariant?.modelId === model.id && visible(barrel.barrelVariant.status)
      ? barrel.barrelVariant
      : null;

  const layers: Layer[] = [
    ...(variant ? [{ level: "variant", chapters: variant.chapters }] : []),
    ...(model ? [{ level: "model", chapters: model.chapters }] : []),
    ...(family ? [{ level: "family", chapters: family.chapters }] : []),
    { level: "cooperage", chapters: cooperage.chapters },
  ];

  const chapters: StoryChapter[] = [];
  for (const key of ["origin", "wood", "craft", "special"] as const) {
    // "What makes it special" is about the model: never borrowed from the cooperage.
    const pool = key === "special" ? layers.filter((l) => l.level !== "cooperage") : layers;
    const body = pickChapter(key, pool, includeDrafts);
    if (body) chapters.push({ key, title: CHAPTER_LABELS[key], paragraphs: split(body) });
  }

  if (wine) {
    const makerNote = pickChapter("wine", layers.filter((l) => l.level !== "cooperage"), includeDrafts);
    const paragraphs = composeWineChapter(wine, {
      modelName: model?.name ?? null,
      recommendedVarieties: model?.recommendedVarieties ?? null,
      recommendedWines: model?.recommendedWines ?? family?.recommendedWines ?? null,
      sensoryGoals: model?.sensoryGoals ?? null,
      makerNote,
    });
    chapters.push({ key: "wine", title: CHAPTER_LABELS.wine, paragraphs, perProduction: true });
  }

  const technical: TechRow[] = [];
  const add = (label: string, value: string | number | null | undefined) => {
    if (value !== null && value !== undefined && String(value).trim()) technical.push({ label, value: String(value).trim() });
  };
  add("Tonelería", cooperage.name);
  add("Sede", cooperage.location);
  add("Fundación", cooperage.foundedYear);
  if (model) {
    add("Modelo", model.name);
    add("Familia", family?.name);
    add("Línea", model.line);
    add("Especie de roble", model.oakSpecies ?? family?.oakSpecies);
    add("Origen de la madera", model.oakOrigin);
    add("Grano", model.grain);
    add("Secado", model.seasoning);
    add("Tostado", model.toast);
    add("Capacidades", model.capacities);
    add("Crianza recomendada", model.agingGuidance);
    add("Recomendada para", model.recommendedWines);
    add("Período", model.period);
  }
  if (variant) {
    add("Variante", variant.name);
    add("Sobre la variante", variant.description);
  }
  add("Madera de la tonelería", cooperage.woodSourcing);
  add("Secado en la tonelería", cooperage.seasoning);
  add("Técnicas", cooperage.techniques);
  add("Innovaciones", cooperage.innovations);

  const seen = new Set<string>();
  const sources: StorySource[] = [];
  for (const s of [...(variant?.sources ?? []), ...(model?.sources ?? []), ...(family?.sources ?? []), ...cooperage.sources]) {
    if (seen.has(s.url) || !/^https:\/\//.test(s.url)) continue;
    seen.add(s.url);
    sources.push({ title: s.title, url: s.url, publisher: s.publisher, secondary: s.kind !== "official" });
  }

  return {
    cooperageName: cooperage.name,
    cooperageLocation: cooperage.location,
    cooperageWebsite: cooperage.website && /^https:\/\//.test(cooperage.website) ? cooperage.website : null,
    modelName: model?.name ?? null,
    familyName: family?.name ?? null,
    variantName: variant?.name ?? null,
    manufactureYear: barrel.manufactureYearConfirmed ? barrel.manufactureYear : null,
    chapters,
    technical,
    sources,
  };
}

/** 1-based position of `projectId` among the barrel's wines, oldest first; null if not found. */
export async function productionUseNumber(barrelId: string, projectId: string): Promise<number | null> {
  const rows = await prisma.wineProject.findMany({
    where: { barrelId },
    orderBy: [{ startDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    select: { id: true },
  });
  const i = rows.findIndex((r) => r.id === projectId);
  return i === -1 ? null : i + 1;
}
