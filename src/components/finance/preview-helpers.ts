import type { EntryContext, ExistingCharges } from "@/lib/finance/queries";
import { dedupePlan, periodsOverlap, resolvePrice, type ShareInput } from "@/lib/finance/rules";

type Barrel = EntryContext["barrels"][number];
type Concept = EntryContext["concepts"][number];

/**
 * Default responsibility for a barrel: its configured split; otherwise its single active owner at
 * 100 %. A shared barrel without a split returns null — an equal split is never assumed.
 */
export function defaultShares(barrel: Barrel): ShareInput[] | null {
  if (barrel.responsibility.length) return barrel.responsibility.map((r) => ({ ownerId: r.ownerId, percent: r.percent }));
  const active = barrel.owners.filter((o) => o.active);
  if (active.length === 1) return [{ ownerId: active[0].ownerId, percent: 10000 }];
  return null;
}

/** Suggested price, same hierarchy as the server (production > barrel > owner > catalog). */
export function suggest(concept: Concept, ctx: { shares: ShareInput[] | null; barrelId: string | null; productionId: string | null; date: string }) {
  return resolvePrice(concept.prices, concept.agreements as Parameters<typeof resolvePrice>[1], {
    ownerId: ctx.shares?.length === 1 ? ctx.shares[0].ownerId : null,
    barrelId: ctx.barrelId,
    productionId: ctx.productionId,
    date: ctx.date,
  });
}

/** Why this line would be refused as a duplicate (null = fine). Mirrors the server check. */
export function duplicateReason(concept: Concept, line: { barrelId: string | null; productionId: string | null; periodStart: string | null; periodEnd: string | null }, existing: ExistingCharges): string | null {
  const plan = dedupePlan({ conceptKey: concept.key, frequency: concept.billingFrequency, barrelId: line.barrelId, productionId: line.productionId, periodStart: line.periodStart, periodEnd: line.periodEnd });
  if (plan.error) return plan.error;
  if (plan.key && existing.keys.includes(plan.key)) return line.productionId ? "Ya cobrado para este vino" : "Ya cobrado para esta barrica";
  if (plan.checkPeriodOverlap && line.barrelId) {
    const clash = existing.periods.find((p) => p.conceptId === concept.id && p.barrelId === line.barrelId && periodsOverlap({ start: line.periodStart!, end: line.periodEnd! }, p));
    if (clash) return `Período superpuesto con ${clash.label ?? `${clash.start} a ${clash.end}`}`;
  }
  return null;
}
