import { prisma } from "@/lib/prisma";
import type { Actor } from "@/lib/owners/service";
import { addDays, addMonths, dateToIso, decimalToMilli, parsePercentList, type IsoDate } from "./money";
import { dedupePlan, defaultQuantityMilli, periodsOverlap, yearPeriod, type ShareInput } from "./rules";
import { todayInArgentina } from "./compute";
import { AlreadyDone, createCharges, FinanceError, suggestPrice, type ChargeInput } from "./service";

/**
 * Charges generated on their own when a wine enters a barrel, so staff do not
 * load each one by hand in Finanzas.
 *
 * Which template applies depends on which wine of the barrel this is: the 1st
 * wine (a new barrel) uses the «Año 1» template, the 2nd and 3rd «Años 2 y 3»,
 * the 4th «Año 4». The mapping is configurable in Finanzas → Plantillas
 * (setting `auto_templates`); without it, templates are found by name.
 *
 * Prices are the owner's special prices when they have them, the general
 * catalog otherwise (same resolution as every other charge: suggestPrice).
 * What is owed now (barrel, wine) is confirmed; what comes later (monthly
 * maintenance, bottling) is created as "estimated" with its due dates, so the
 * customer sees when each part falls due and Finanzas can project it.
 *
 * It never blocks the barrel or production that triggered it: when something
 * is missing (no owner, shared barrel without a split, no price) it returns a
 * reason and the charges can still be applied by hand from the template.
 */

export const AUTO_TEMPLATE_SETTING = "auto_templates";
export const AUTO_SLOTS = ["1", "2", "4"] as const;
export type AutoSlot = (typeof AUTO_SLOTS)[number];
export const AUTO_SLOT_LABELS: Record<AutoSlot, string> = {
  "1": "1.er vino (barrica nueva)",
  "2": "2.º y 3.er vino",
  "4": "4.º vino",
};
const NAME_FALLBACK: Record<AutoSlot, RegExp> = {
  "1": /^año\s*1\b/i,
  "2": /^años?\s*2/i,
  "4": /^año\s*4\b/i,
};

/** Which template slot applies to the n-th wine of a barrel (1-based). null = none (5th wine onwards). */
export function slotForWine(n: number): AutoSlot | null {
  if (n === 1) return "1";
  if (n === 2 || n === 3) return "2";
  if (n === 4) return "4";
  return null;
}

export async function loadAutoTemplateIds(): Promise<Record<AutoSlot, string | null>> {
  const [setting, templates] = await Promise.all([
    prisma.finSetting.findUnique({ where: { key: AUTO_TEMPLATE_SETTING } }),
    prisma.finTemplate.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } }),
  ]);
  let saved: Partial<Record<AutoSlot, string>> = {};
  if (setting?.value) {
    try {
      saved = JSON.parse(setting.value);
    } catch {
      saved = {};
    }
  }
  const out = {} as Record<AutoSlot, string | null>;
  for (const slot of AUTO_SLOTS) {
    if (slot in saved) {
      // An explicit choice ("" = none) wins over the name fallback.
      const id = saved[slot];
      out[slot] = id && templates.some((t) => t.id === id) ? id : null;
    } else {
      out[slot] = templates.find((t) => NAME_FALLBACK[slot].test(t.name.trim()))?.id ?? null;
    }
  }
  return out;
}

export type AutoChargesResult =
  | { status: "applied"; templateName: string; count: number; skipped: string[] }
  | { status: "skipped"; reason: string };

export async function applyAutoCharges(productionId: string, actor: Actor): Promise<AutoChargesResult> {
  const production = await prisma.wineProject.findUnique({
    where: { id: productionId },
    select: { id: true, barrelId: true, startDate: true, volumeLiters: true, estimatedAgingMonths: true, createdAt: true },
  });
  if (!production?.barrelId) return { status: "skipped", reason: "El vino no está en una barrica." };
  const barrelId = production.barrelId;

  // Which wine of the barrel is this one (by start, then creation).
  const wines = await prisma.wineProject.findMany({ where: { barrelId }, select: { id: true }, orderBy: [{ startDate: "asc" }, { createdAt: "asc" }] });
  const n = wines.findIndex((w) => w.id === production.id) + 1;
  const slot = slotForWine(n);
  if (!slot) return { status: "skipped", reason: `Es el vino n.º ${n} de la barrica: no hay plantilla automática para ese año. Aplicá la que corresponda desde Finanzas → Plantillas.` };

  const templateId = (await loadAutoTemplateIds())[slot];
  if (!templateId) return { status: "skipped", reason: `No hay plantilla automática configurada para el ${AUTO_SLOT_LABELS[slot]}.` };
  const template = await prisma.finTemplate.findUnique({ where: { id: templateId }, include: { items: { orderBy: { sortOrder: "asc" }, include: { concept: true } } } });
  if (!template) return { status: "skipped", reason: "La plantilla automática ya no existe." };

  // Who pays: the barrel's configured split, or its single active owner. Never an assumed equal split.
  const [responsibility, owners] = await Promise.all([
    prisma.finResponsibility.findMany({ where: { barrelId } }),
    prisma.barrelOwnership.findMany({ where: { barrelId, endedAt: null, owner: { status: "active" } }, select: { ownerId: true } }),
  ]);
  let shares: ShareInput[];
  if (responsibility.length) shares = responsibility.map((r) => ({ ownerId: r.ownerId, percent: Math.round(Number(r.percent) * 100) }));
  else if (owners.length === 1) shares = [{ ownerId: owners[0].ownerId, percent: 10000 }];
  else if (owners.length === 0) return { status: "skipped", reason: "La barrica no tiene cliente: los cargos se generan cuando tenga uno." };
  else return { status: "skipped", reason: "La barrica es compartida y no tiene reparto definido entre sus clientes." };

  // Due dates follow the wine's start; the charge is issued (and priced) today.
  const refDate: IsoDate = dateToIso(production.startDate) ?? dateToIso(production.createdAt)!;
  const issueDate = todayInArgentina();
  const owedNowDue = refDate > issueDate ? refDate : issueDate;
  const [y, m] = refDate.split("-").map(Number);
  const bottlingDate = production.estimatedAgingMonths ? addMonths(refDate, production.estimatedAgingMonths) : addMonths(refDate, 12);

  // Already charged (a retry, or charges loaded by hand before): skipped instead of failing the lot.
  const existing = await prisma.finCharge.findMany({
    where: { barrelId, status: "active" },
    select: { dedupeKey: true, conceptId: true, periodStart: true, periodEnd: true },
  });
  const keys = new Set(existing.map((c) => c.dedupeKey).filter(Boolean));

  const lines: ChargeInput[] = [];
  const skipped: string[] = [];
  for (const it of template.items) {
    const c = it.concept;
    if (!it.included || !c.active) continue;
    const lineProductionId = c.attachTo === "production" ? production.id : null;
    const period = c.billingFrequency === "monthly" ? yearPeriod(y, m) : null;

    const plan = dedupePlan({ conceptKey: c.key, frequency: c.billingFrequency, barrelId, productionId: lineProductionId, periodStart: period?.start ?? null, periodEnd: period?.end ?? null });
    if (plan.key && keys.has(plan.key)) {
      skipped.push(`${c.name}: ya estaba cobrado`);
      continue;
    }
    if (plan.checkPeriodOverlap && period) {
      const clash = existing.some((e) => e.conceptId === c.id && e.periodStart && e.periodEnd && periodsOverlap(period, { start: dateToIso(e.periodStart)!, end: dateToIso(e.periodEnd)! }));
      if (clash) {
        skipped.push(`${c.name}: ya hay un período cobrado que se superpone`);
        continue;
      }
    }

    const qtyMilli = it.quantity !== null
      ? decimalToMilli(it.quantity.toString())
      : defaultQuantityMilli({ quantitySource: c.quantitySource, defaultQuantityMilli: c.defaultQuantity === null ? null : decimalToMilli(c.defaultQuantity.toString()) }, { productionLiters: production.volumeLiters });
    const price = await suggestPrice(c.id, { ownerId: shares.length === 1 ? shares[0].ownerId : null, barrelId, productionId: lineProductionId, date: issueDate });
    if (!price) {
      skipped.push(`${c.name}: no tiene precio vigente`);
      continue;
    }

    // Owed now vs. later. The template's own due offset / installments win when it sets them.
    let estimated = it.estimated;
    let count = it.installments || 1;
    let firstDueDate: IsoDate = it.dueOffsetDays !== null ? addDays(owedNowDue, it.dueOffsetDays) : owedNowDue;
    if (c.billingTrigger === "periodic") {
      estimated = true;
      if (count <= 1 && c.billingFrequency === "monthly") count = Math.max(1, Math.round(qtyMilli / 1000));
      if (it.dueOffsetDays === null) firstDueDate = refDate;
    } else if (c.billingTrigger === "bottling") {
      estimated = true;
      if (it.dueOffsetDays === null) firstDueDate = bottlingDate;
    }

    lines.push({
      conceptId: c.id,
      barrelId,
      productionId: lineProductionId,
      periodLabel: period?.label ?? null,
      periodStart: period?.start ?? null,
      periodEnd: period?.end ?? null,
      qtyMilli,
      unitPriceMinor: price.unitPriceMinor,
      currency: price.currency,
      discountMinor: 0,
      issueDate,
      shares,
      installments: {
        count,
        percents: it.installmentPercents?.trim() ? parsePercentList(it.installmentPercents, count) ?? undefined : undefined,
        firstDueDate,
        intervalMonths: it.installmentIntervalMonths || 1,
      },
      estimated,
      adminNotes: it.note ? `${it.note} · Generado automáticamente` : "Generado automáticamente",
      templateId: template.id,
    });
  }

  if (lines.length === 0) {
    return { status: "skipped", reason: skipped.length ? `No quedó nada para generar (${skipped.join("; ")}).` : "La plantilla no tiene conceptos incluidos." };
  }
  try {
    // One operation per wine: a retry or a double submit never charges twice.
    const created = await createCharges({ kind: "template", key: `auto-${production.id}`, summary: `${template.name} · automático` }, lines, actor);
    return { status: "applied", templateName: template.name, count: created.length, skipped };
  } catch (e) {
    if (e instanceof AlreadyDone) return { status: "skipped", reason: "Los cargos automáticos de este vino ya estaban generados." };
    if (e instanceof FinanceError) return { status: "skipped", reason: e.message };
    throw e;
  }
}

/** Query string the barrel page reads to say what happened with the automatic charges. */
export function autoChargesQuery(r: AutoChargesResult): string {
  const q = new URLSearchParams(r.status === "applied" ? { cargos: String(r.count), plantilla: r.templateName, ...(r.skipped.length ? { omitidos: r.skipped.join("; ") } : {}) } : { cargos: "0", motivo: r.reason });
  return `?${q.toString()}`;
}

/** Never throws: the barrel or wine that triggered it is already saved. */
export async function applyAutoChargesSafely(productionId: string, actor: Actor): Promise<AutoChargesResult> {
  try {
    return await applyAutoCharges(productionId, actor);
  } catch (e) {
    console.error("auto charges failed", e instanceof Error ? e.message : "unknown error");
    return { status: "skipped", reason: "No se pudieron generar los cargos automáticos. Aplicá la plantilla desde Finanzas." };
  }
}
