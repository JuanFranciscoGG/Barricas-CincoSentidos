// Pure composition of the customer-facing "Conocé tu barrica" story from data
// that was already loaded and filtered by visibility (see story.ts). No
// database access here, so the publication rules are unit tested directly.

import type { ChapterKey } from "./status";

export interface ChapterRow {
  chapter: string;
  body: string;
  title: string | null;
  status: string;
}

export interface Layer {
  /** "variant" | "model" | "family" | "cooperage" — most specific first. */
  level: string;
  chapters: ChapterRow[];
}

/**
 * The most specific visible text for one chapter. `origin` always belongs to
 * the cooperage (where the barrel comes from); the others may be refined by
 * the family, the model or the variant.
 */
export function pickChapter(key: ChapterKey, layers: Layer[], includeDrafts = false): string | null {
  const eligible = key === "origin" ? layers.filter((l) => l.level === "cooperage") : layers;
  for (const layer of eligible) {
    const row = layer.chapters.find((c) => c.chapter === key && (includeDrafts ? c.status !== "hidden" : c.status === "published"));
    if (row?.body.trim()) return row.body.trim();
  }
  return null;
}

export interface WineContext {
  variety: string;
  vintage: number | null;
  daysAging: number | null;
  agingEnded: boolean;
  bottled: boolean;
  /** 1-based position of this wine among the barrel's productions at the winery, or null if unknown. */
  useNumber: number | null;
}

export interface WineGuidance {
  modelName: string | null;
  /** Comma-separated varieties the maker explicitly recommends. */
  recommendedVarieties: string | null;
  recommendedWines: string | null;
  sensoryGoals: string | null;
  /** The model's own "wine" chapter (maker guidance), if published. */
  makerNote: string | null;
}

const COMBINING = /[̀-ͯ]/g;
const fold = (s: string) => s.normalize("NFD").replace(COMBINING, "").toLowerCase().trim();

const ordinal = (n: number) =>
  ["primer", "segundo", "tercer", "cuarto", "quinto", "sexto", "séptimo", "octavo", "noveno", "décimo"][n - 1] ?? `${n}.º`;

function monthsLabel(days: number): string {
  const months = Math.floor(days / 30.44);
  if (months < 1) return days === 1 ? "un día" : `${days} días`;
  return months === 1 ? "un mes" : `${months} meses`;
}

/**
 * Chapter 5, "La relación con tu vino". Built only from the current
 * production's real data and the maker's published guidance: it states what
 * the barrel is DESIGNED to contribute and never claims a tasting result.
 */
export function composeWineChapter(wine: WineContext, guide: WineGuidance): string[] {
  const paragraphs: string[] = [];
  const wineName = `${wine.variety}${wine.vintage ? ` ${wine.vintage}` : ""}`;

  if (wine.daysAging !== null && wine.daysAging >= 0) {
    const span = monthsLabel(wine.daysAging);
    paragraphs.push(
      wine.agingEnded || wine.bottled
        ? `Tu ${wineName} pasó ${span} en esta barrica.`
        : `Tu ${wineName} lleva ${span} en esta barrica.`
    );
  } else {
    paragraphs.push(`Esta barrica acompaña la crianza de tu ${wineName}.`);
  }

  const varieties = (guide.recommendedVarieties ?? "").split(",").map(fold).filter(Boolean);
  const recommended = varieties.length > 0 && varieties.some((v) => fold(wine.variety).includes(v));
  if (recommended && guide.modelName) {
    paragraphs.push(`La tonelería recomienda ${guide.modelName} expresamente para ${wine.variety}.`);
  }
  if (guide.sensoryGoals) {
    paragraphs.push(`Lo que su fabricante buscó con este diseño: ${lowerFirst(guide.sensoryGoals)}`);
  }
  if (guide.makerNote) paragraphs.push(guide.makerNote);
  // Skip the generic line when the maker note already says the same thing.
  const saidInNote = (guide.makerNote ?? "").toLowerCase().includes((guide.recommendedWines ?? "").toLowerCase().replace(/\.$/, ""));
  if (guide.recommendedWines && !recommended && !saidInNote) {
    paragraphs.push(`El fabricante la propone para: ${lowerFirst(guide.recommendedWines)}.`);
  }

  if (wine.useNumber !== null && wine.useNumber >= 1) {
    paragraphs.push(
      wine.useNumber === 1
        ? `Es el primer vino que esta barrica cría en Cinco Sentidos. En general, una barrica cede más aromas y taninos en sus primeros usos.`
        : `Es el ${ordinal(wine.useNumber)} vino que esta barrica cría en Cinco Sentidos. Con cada uso, una barrica suele ceder menos aromas y taninos propios y gana protagonismo el intercambio lento con el aire.`
    );
  }

  paragraphs.push(
    "Todo esto describe lo que la barrica puede aportar, no un resultado garantizado: el vino final depende también de la uva, del tiempo de crianza, de los usos previos de la barrica, de la cava y de las decisiones de nuestro equipo enológico."
  );
  return paragraphs;
}

function lowerFirst(s: string): string {
  const t = s.trim();
  if (!t) return t;
  // Keep proper nouns / acronyms (two capitals in a row) as they are.
  if (/^[A-ZÁÉÍÓÚÑ]{2}/.test(t)) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
}
