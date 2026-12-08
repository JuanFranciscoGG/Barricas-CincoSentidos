// Identification of an inventory designation ("SM PREMIUN 19") against the
// barrel library. Pure functions only (no database), so every rule is unit
// tested in match.test.ts. The database side lives in identify.ts.
//
// Rules, in order:
//   1. Normalize spacing, case, accents and punctuation.
//   2. Split off a trailing manufacture-year candidate (never inferred otherwise).
//   3. Exact lookup of the remaining designation in the APPROVED aliases.
//   4. Without an alias, a cooperage is recognised only by an unambiguous token
//      of its name (e.g. "NADALIE"), giving a partial identification with NO model.
//   5. Text similarity is used only to SUGGEST aliases for review; it never
//      assigns a cooperage, model or variant.

import type { IdentificationStatus } from "./status";

const COMBINING_MARKS = /[̀-ͯ]/g;

/** Uppercase, accent-free, single-spaced; "N°3" / "N° 3" / "Nº3" all become "N3". */
export function normalizeDesignation(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .toUpperCase()
    .replace(/\bN\s*[°º]\s*/g, "N")
    .replace(/[°º.,;:/\\\-_()'"]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface SplitDesignation {
  normalized: string;
  /** The designation without its year: the key aliases are stored under. */
  labelKey: string;
  /** Manufacture-year CANDIDATE (from a trailing "19" or "2019"), or null. */
  year: number | null;
}

/**
 * The year is only read from the LAST token, as two digits ("19" → 2019) or
 * four ("2025"), and only within a plausible range up to next year. Nothing
 * else is ever read as a year, and a designation without one has none.
 */
export function splitDesignation(raw: string, now: Date = new Date()): SplitDesignation {
  const normalized = normalizeDesignation(raw);
  const tokens = normalized ? normalized.split(" ") : [];
  const maxYear = now.getFullYear() + 1;
  let year: number | null = null;
  const last = tokens[tokens.length - 1];
  if (tokens.length > 1 && last) {
    if (/^\d{2}$/.test(last)) {
      const y = 2000 + Number(last);
      if (y >= 2010 && y <= maxYear) year = y;
    } else if (/^\d{4}$/.test(last)) {
      const y = Number(last);
      if (y >= 2000 && y <= maxYear) year = y;
    }
  }
  const labelTokens = year === null ? tokens : tokens.slice(0, -1);
  return { normalized, labelKey: labelTokens.join(" "), year };
}

export interface AliasLike {
  id: string;
  labelKey: string;
  status: string;
  cooperageId: string | null;
  modelId: string | null;
  variantId: string | null;
}

export interface CooperageTokens {
  id: string;
  /** Comma-separated unambiguous name tokens, as stored in Cooperage.matchTokens. */
  matchTokens: string | null;
}

export interface Suggestion {
  aliasId: string;
  labelKey: string;
  score: number;
}

export interface IdentificationResult extends SplitDesignation {
  status: IdentificationStatus;
  aliasId: string | null;
  cooperageId: string | null;
  modelId: string | null;
  variantId: string | null;
  suggestions: Suggestion[];
  /** Human-readable reason, for the admin only. */
  reason: string;
}

function bigrams(s: string): string[] {
  const t = ` ${s} `;
  const out: string[] = [];
  for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  return out;
}

/** Sørensen–Dice similarity on character bigrams, 0..1. */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a);
  const counts = new Map<string, number>();
  for (const g of bigrams(b)) counts.set(g, (counts.get(g) ?? 0) + 1);
  let hits = 0;
  for (const g of A) {
    const c = counts.get(g) ?? 0;
    if (c > 0) {
      hits++;
      counts.set(g, c - 1);
    }
  }
  return (2 * hits) / (A.length + bigrams(b).length);
}

function tokensOf(c: CooperageTokens): string[] {
  return (c.matchTokens ?? "")
    .split(",")
    .map((t) => normalizeDesignation(t))
    .filter(Boolean);
}

/** True when `phrase` appears in `label` as whole words. */
function containsPhrase(label: string, phrase: string): boolean {
  return ` ${label} `.includes(` ${phrase} `);
}

const SUGGESTION_THRESHOLD = 0.55;

export function identifyDesignation(
  raw: string,
  aliases: AliasLike[],
  cooperages: CooperageTokens[],
  now: Date = new Date()
): IdentificationResult {
  const split = splitDesignation(raw, now);
  const empty = { aliasId: null, cooperageId: null, modelId: null, variantId: null, suggestions: [] as Suggestion[] };
  if (!split.labelKey) return { ...split, ...empty, status: "unidentified", reason: "Denominación vacía." };

  const alias = aliases.find((a) => a.labelKey === split.labelKey);
  if (alias && (alias.status === "verified" || alias.status === "partial")) {
    return {
      ...split,
      status: alias.status,
      aliasId: alias.id,
      cooperageId: alias.cooperageId,
      modelId: alias.modelId,
      variantId: alias.variantId,
      suggestions: [],
      reason: "Equivalencia aprobada.",
    };
  }

  const suggestions = aliases
    .filter((a) => a.labelKey !== split.labelKey && (a.status === "verified" || a.status === "partial"))
    .map((a) => ({ aliasId: a.id, labelKey: a.labelKey, score: similarity(split.labelKey, a.labelKey) }))
    .filter((s) => s.score >= SUGGESTION_THRESHOLD)
    .sort((x, y) => y.score - x.score)
    .slice(0, 3);

  // A cooperage named by one of its unambiguous tokens. If two cooperages
  // match, nothing is assigned.
  const matched = cooperages.filter((c) => tokensOf(c).some((t) => containsPhrase(split.labelKey, t)));
  if (matched.length === 1 && !(alias && alias.status === "unidentified")) {
    return {
      ...split,
      ...empty,
      status: "partial",
      aliasId: alias?.id ?? null,
      cooperageId: matched[0].id,
      suggestions,
      reason: "Tonelería reconocida por su nombre; el modelo queda sin asignar hasta revisarlo.",
    };
  }

  if (alias) {
    return {
      ...split,
      ...empty,
      status: alias.status === "unidentified" ? "unidentified" : "pending",
      aliasId: alias.id,
      suggestions,
      reason: alias.status === "unidentified" ? "Revisada: no se pudo identificar." : "Equivalencia registrada, pendiente de revisión.",
    };
  }

  return {
    ...split,
    ...empty,
    status: suggestions.length > 0 || matched.length > 1 ? "pending" : "unidentified",
    suggestions,
    reason:
      matched.length > 1
        ? "El nombre coincide con más de una tonelería."
        : suggestions.length > 0
          ? "Sin equivalencia aprobada; hay sugerencias por parecido para revisar."
          : "Sin equivalencia aprobada ni tonelería reconocible.",
  };
}
