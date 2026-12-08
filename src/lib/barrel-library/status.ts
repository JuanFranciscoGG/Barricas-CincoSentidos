// Plain-string "enums" of the barrel library (the database stores them as text,
// like every other status column in this project — see src/lib/enums.ts).

export const IDENTIFICATION_STATUSES = ["verified", "partial", "pending", "unidentified"] as const;
export type IdentificationStatus = (typeof IDENTIFICATION_STATUSES)[number];

export const IDENTIFICATION_STATUS_LABELS: Record<IdentificationStatus, string> = {
  verified: "Verificado",
  partial: "Identificación parcial",
  pending: "Pendiente de revisión",
  unidentified: "Sin identificar",
};

export const LIBRARY_STATUSES = ["draft", "published", "hidden"] as const;
export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];

export const LIBRARY_STATUS_LABELS: Record<LibraryStatus, string> = {
  draft: "Borrador",
  published: "Publicado",
  hidden: "Oculto",
};

export const SOURCE_KINDS = ["official", "official_distributor", "secondary"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const SOURCE_KIND_LABELS: Record<SourceKind, string> = {
  official: "Oficial del fabricante",
  official_distributor: "Distribuidor oficial (secundaria)",
  secondary: "Secundaria",
};

/** Narrative chapters, in reading order. "wine" is composed per production at request time. */
export const CHAPTER_KEYS = ["intro", "origin", "wood", "craft", "special", "wine"] as const;
export type ChapterKey = (typeof CHAPTER_KEYS)[number];

export const CHAPTER_LABELS: Record<ChapterKey, string> = {
  intro: "Introducción",
  origin: "1 · El origen de tu barrica",
  wood: "2 · Una madera cuidadosamente seleccionada",
  craft: "3 · El arte de fabricar una barrica",
  special: "4 · ¿Qué hace especial a tu barrica?",
  wine: "5 · La relación con tu vino",
};

export function isIdentificationStatus(v: string): v is IdentificationStatus {
  return (IDENTIFICATION_STATUSES as readonly string[]).includes(v);
}
export function isLibraryStatus(v: string): v is LibraryStatus {
  return (LIBRARY_STATUSES as readonly string[]).includes(v);
}
export function isChapterKey(v: string): v is ChapterKey {
  return (CHAPTER_KEYS as readonly string[]).includes(v);
}
