import { prisma } from "@/lib/prisma";
import { identifyDesignation, splitDesignation, type IdentificationResult } from "./match";

async function matchContext() {
  const [aliases, cooperages] = await Promise.all([
    prisma.barrelAlias.findMany({ select: { id: true, labelKey: true, status: true, cooperageId: true, modelId: true, variantId: true } }),
    prisma.cooperage.findMany({ select: { id: true, matchTokens: true } }),
  ]);
  return { aliases, cooperages };
}

/** Dry run: what the matcher would conclude for a designation (no writes). */
export async function previewIdentification(raw: string): Promise<IdentificationResult> {
  const { aliases, cooperages } = await matchContext();
  return identifyDesignation(raw, aliases, cooperages);
}

function noteFor(result: IdentificationResult, suggestionLabels: string[]): string {
  const parts = [result.reason];
  if (suggestionLabels.length) parts.push(`Sugerencias: ${suggestionLabels.join(" · ")}`);
  return parts.join(" ");
}

/**
 * Re-runs the automatic identification for one barrel. Never rewrites the
 * original inventory designation, never overrides a manual identification
 * (unless `force`), and only proposes a manufacture year while staff have not
 * confirmed one. A designation nobody has reviewed yet is queued as a pending
 * alias so it shows up in "Equivalencias pendientes".
 */
export async function identifyBarrel(barrelId: string, opts: { force?: boolean } = {}) {
  const barrel = await prisma.barrel.findUnique({
    where: { id: barrelId },
    select: { id: true, inventoryName: true, identificationSource: true, manufactureYearConfirmed: true },
  });
  if (!barrel) return null;
  if (barrel.identificationSource === "manual" && !opts.force) return null;

  if (!barrel.inventoryName?.trim()) {
    return prisma.barrel.update({
      where: { id: barrelId },
      data: {
        cooperageId: null,
        barrelModelId: null,
        barrelVariantId: null,
        identificationStatus: "unidentified",
        identificationSource: "auto",
        identificationNote: "Sin denominación de inventario.",
        ...(barrel.manufactureYearConfirmed ? {} : { manufactureYear: null }),
      },
    });
  }

  const { aliases, cooperages } = await matchContext();
  const result = identifyDesignation(barrel.inventoryName, aliases, cooperages);

  if (!result.aliasId && result.labelKey) {
    await prisma.barrelAlias.upsert({
      where: { labelKey: result.labelKey },
      update: {},
      create: { labelKey: result.labelKey, example: barrel.inventoryName.trim(), status: "pending" },
    });
  }

  return prisma.barrel.update({
    where: { id: barrelId },
    data: {
      cooperageId: result.cooperageId,
      barrelModelId: result.modelId,
      barrelVariantId: result.variantId,
      identificationStatus: result.status,
      identificationSource: "auto",
      identificationNote: noteFor(result, result.suggestions.map((s) => s.labelKey)),
      ...(barrel.manufactureYearConfirmed ? {} : { manufactureYear: result.year }),
    },
  });
}

/** Re-identifies every barrel with an automatic identification (e.g. after an alias was approved). */
export async function reidentifyBarrels(filter?: { labelKey?: string }) {
  const barrels = await prisma.barrel.findMany({
    where: { inventoryName: { not: null }, OR: [{ identificationSource: null }, { identificationSource: "auto" }] },
    select: { id: true, inventoryName: true },
  });
  const targets = filter?.labelKey
    ? barrels.filter((b) => splitDesignation(b.inventoryName ?? "").labelKey === filter.labelKey)
    : barrels;
  for (const b of targets) await identifyBarrel(b.id);
  return targets.length;
}
