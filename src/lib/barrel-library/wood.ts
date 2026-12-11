import { prisma } from "@/lib/prisma";

/**
 * Oak origin and toast for the customer's "Tu vino, explicado" and "Su barrica" cards, taken from the
 * barrel the winery identified in the library (model, its family, its toast version). Only an
 * unambiguous answer counts: a model sold in French OR American oak, or offered in several toasts,
 * says nothing about this particular barrel. Then the barrel's own manual fields are used.
 */

export type OakKey = "french-oak" | "american-oak";
export type ToastKey = "light-toast" | "medium-toast" | "medium-plus-toast" | "heavy-toast";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function oakKeyFromText(...texts: (string | null | undefined)[]): OakKey | null {
  const t = fold(texts.filter(Boolean).join(" "));
  if (!t.trim()) return null;
  const french = /franc[eé]s|francia|petraea|sesil|robur|allier|troncais|vosges|nevers|limousin/.test(t);
  const american = /american|alba|estados unidos|apalache|missouri/.test(t);
  if (french === american) return null; // neither, or both (a blend or a choice)
  return french ? "french-oak" : "american-oak";
}

const TOAST_CODES: Record<string, ToastKey> = {
  "LT": "light-toast",
  "LT+": "light-toast",
  "MT": "medium-toast",
  "LMT": "medium-toast",
  "MT+": "medium-plus-toast",
  "HT": "heavy-toast",
};

/** A single, documented toast (a version's code, or a model that only comes in one toast). */
export function toastKeyFromText(text: string | null | undefined): ToastKey | null {
  if (!text?.trim()) return null;
  const code = text.trim().toUpperCase();
  if (TOAST_CODES[code]) return TOAST_CODES[code];
  const t = fold(text);
  if (/[,/]| y | o /.test(t)) return null; // several toasts on offer
  const m = t.match(/\((l?mt\+?|lt\+?|ht)\)/i);
  if (m) return TOAST_CODES[m[1].toUpperCase()] ?? null;
  if (/medio[- ]?(alto|plus)|medium[- ]?plus/.test(t)) return "medium-plus-toast";
  if (/\bmedio\b|\bmedium\b/.test(t)) return "medium-toast";
  if (/\bligero\b|\blight\b|\bsuave\b/.test(t)) return "light-toast";
  if (/\bfuerte\b|\balto\b|\bheavy\b/.test(t)) return "heavy-toast";
  return null;
}

export async function barrelWoodKeys(barrelId: string): Promise<{ oakOriginKey: string | null; toastLevelKey: string | null }> {
  const b = await prisma.barrel.findUnique({
    where: { id: barrelId },
    select: {
      oakOriginKnowledgeKey: true,
      toastLevelKnowledgeKey: true,
      barrelModel: { select: { status: true, oakSpecies: true, oakOrigin: true, toast: true, family: { select: { status: true, oakSpecies: true, oakOrigin: true } } } },
      barrelVariant: { select: { status: true, name: true, toastCode: true } },
    },
  });
  if (!b) return { oakOriginKey: null, toastLevelKey: null };
  const model = b.barrelModel?.status === "published" ? b.barrelModel : null;
  const family = model?.family?.status === "published" ? model.family : null;
  const variant = b.barrelVariant?.status === "published" ? b.barrelVariant : null;

  const oak = model ? oakKeyFromText(model.oakSpecies, model.oakOrigin) ?? (family ? oakKeyFromText(family.oakSpecies, family.oakOrigin) : null) : null;
  const toast = (variant ? toastKeyFromText(variant.toastCode) ?? toastKeyFromText(variant.name) : null) ?? (model ? toastKeyFromText(model.toast) : null);
  return { oakOriginKey: oak ?? b.oakOriginKnowledgeKey, toastLevelKey: toast ?? b.toastLevelKnowledgeKey };
}
