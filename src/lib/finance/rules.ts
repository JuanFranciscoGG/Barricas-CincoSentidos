/**
 * Business rules of "Finanzas y cobranzas". Pure functions (no I/O), unit-tested in rules.test.ts.
 * Every rule here is either stated in the spec / workbook or is a safety rule (no duplicates, no
 * over-allocation, no cross-currency sums). Nothing computes interest, penalties or automatic charges.
 */
import { addMonths, convertMinor, lineTotal, splitByWeights, type IsoDate } from "./money";

// ---------------------------------------------------------------------------
// Obligation state
// ---------------------------------------------------------------------------

export type ObligationLifecycle = "scheduled" | "confirmed" | "cancelled";
export type ObligationState = "scheduled" | "pending" | "partial" | "paid" | "overdue" | "cancelled";

export const OBLIGATION_STATE_LABELS: Record<ObligationState, string> = {
  scheduled: "Programado",
  pending: "Pendiente",
  partial: "Pago parcial",
  paid: "Pagado",
  overdue: "Vencido",
  cancelled: "Anulado",
};

export interface ObligationFigures {
  /** amountMinor + adjustments (never below 0). */
  final: number;
  /** Active allocations, in the obligation's currency. */
  paid: number;
  outstanding: number;
  state: ObligationState;
}

/**
 * Derived figures of one obligation. Cancelled ones owe nothing. Scheduled (estimated) ones are
 * not owed yet: their outstanding is reported but the state stays "scheduled" and callers must keep
 * them out of receivables. Overdue = something outstanding and a KNOWN due date before today.
 */
export function obligationFigures(
  o: { status: string; amountMinor: number; adjustmentsMinor: number; allocatedMinor: number; dueDate: IsoDate | null },
  today: IsoDate
): ObligationFigures {
  const final = Math.max(0, o.amountMinor + o.adjustmentsMinor);
  const paid = Math.max(0, o.allocatedMinor);
  if (o.status === "cancelled") return { final, paid, outstanding: 0, state: "cancelled" };
  const outstanding = Math.max(0, final - paid);
  if (o.status === "scheduled") return { final, paid, outstanding, state: "scheduled" };
  if (outstanding === 0) return { final, paid, outstanding, state: "paid" };
  if (o.dueDate && o.dueDate < today) return { final, paid, outstanding, state: "overdue" };
  if (paid > 0) return { final, paid, outstanding, state: "partial" };
  return { final, paid, outstanding, state: "pending" };
}

// ---------------------------------------------------------------------------
// Per-currency totals (never mixed)
// ---------------------------------------------------------------------------

export interface CurrencyTotals {
  currency: string;
  charged: number;
  paid: number;
  outstanding: number;
  overdue: number;
  scheduled: number;
  credit: number;
}

export function emptyTotals(currency: string): CurrencyTotals {
  return { currency, charged: 0, paid: 0, outstanding: 0, overdue: 0, scheduled: 0, credit: 0 };
}

export function addToTotals(map: Map<string, CurrencyTotals>, currency: string, f: ObligationFigures) {
  const t = map.get(currency) ?? emptyTotals(currency);
  if (f.state === "cancelled") return void map.set(currency, t);
  if (f.state === "scheduled") {
    t.scheduled += f.outstanding;
  } else {
    t.charged += f.final;
    t.paid += Math.min(f.paid, f.final);
    t.outstanding += f.outstanding;
    if (f.state === "overdue") t.overdue += f.outstanding;
  }
  map.set(currency, t);
}

export function sortTotals(map: Map<string, CurrencyTotals>): CurrencyTotals[] {
  // USD first (the workbook's currency), then alphabetical.
  return [...map.values()].sort((a, b) => (a.currency === "USD" ? -1 : b.currency === "USD" ? 1 : a.currency.localeCompare(b.currency)));
}

// ---------------------------------------------------------------------------
// Pricing precedence
// ---------------------------------------------------------------------------

export type PriceSource = "catalog" | "owner" | "owner_discount" | "barrel" | "production" | "manual" | "opening";

export const PRICE_SOURCE_LABELS: Record<PriceSource, string> = {
  catalog: "Catálogo",
  owner: "Precio especial del cliente",
  owner_discount: "Descuento del cliente",
  barrel: "Precio acordado para la barrica",
  production: "Precio acordado para el vino",
  manual: "Precio ingresado a mano",
  opening: "Saldo inicial",
};

export interface CatalogPrice {
  id: string;
  version: number;
  currency: string;
  unitPriceMinor: number;
  effectiveFrom: IsoDate;
}

/**
 * A special price rule. Either a fixed price (currency + unitPriceMinor) or a percent discount on the
 * catalog price (discountBp, basis points: 1000 = 10 %). allConcepts = the customer's general
 * discount, which applies to every concept without a rule of its own (owner scope only).
 */
export interface Agreement {
  id: string;
  scope: "owner" | "barrel" | "production";
  ownerId: string | null;
  barrelId: string | null;
  productionId: string | null;
  currency: string | null;
  unitPriceMinor: number | null;
  discountBp?: number | null;
  allConcepts?: boolean;
}

/** Catalog price minus a percent discount (basis points), rounded half-up to the cent. */
export function applyDiscountBp(unitPriceMinor: number, discountBp: number): number {
  const v = BigInt(unitPriceMinor) * BigInt(10000 - discountBp);
  return Number((v * BigInt(2) + BigInt(10000)) / BigInt(20000));
}

export interface ResolvedPrice {
  source: PriceSource;
  currency: string;
  unitPriceMinor: number;
  priceId: string | null;
  priceVersion: number | null;
  agreementId: string | null;
  /** Percent discount applied to the catalog price (basis points), when the source is a discount. */
  discountBp?: number | null;
  /** The catalog price in force, for reference (null if the concept has none). */
  catalog: CatalogPrice | null;
}

/** The catalog version in force on `date`: the latest effectiveFrom <= date (ties: higher version). */
export function catalogPriceOn(prices: CatalogPrice[], date: IsoDate): CatalogPrice | null {
  return (
    [...prices]
      .filter((p) => p.effectiveFrom <= date)
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.version - a.version)[0] ?? null
  );
}

/**
 * Suggested unit price. Most specific level wins: production > barrel > owner > catalog. (A manual
 * override on the transaction itself is applied by the caller and recorded as source "manual".)
 */
export function resolvePrice(
  prices: CatalogPrice[],
  agreements: Agreement[],
  ctx: { ownerId?: string | null; barrelId?: string | null; productionId?: string | null; date: IsoDate }
): ResolvedPrice | null {
  const catalog = catalogPriceOn(prices, ctx.date);
  const own = agreements.filter((a) => !a.allConcepts);
  const pick = (scope: Agreement["scope"], match: (a: Agreement) => boolean) => own.find((a) => a.scope === scope && match(a));
  // Most specific wins: wine > barrel > customer's rule for this concept > customer's general discount.
  const agreement =
    (ctx.productionId && pick("production", (a) => a.productionId === ctx.productionId)) ||
    (ctx.barrelId && pick("barrel", (a) => a.barrelId === ctx.barrelId)) ||
    (ctx.ownerId && pick("owner", (a) => a.ownerId === ctx.ownerId)) ||
    (ctx.ownerId && agreements.find((a) => a.allConcepts && a.scope === "owner" && a.ownerId === ctx.ownerId)) ||
    null;
  if (agreement && agreement.discountBp != null) {
    if (!catalog) return null; // a discount needs a catalog price to apply to
    return {
      source: agreement.scope === "owner" ? "owner_discount" : agreement.scope,
      currency: catalog.currency,
      unitPriceMinor: applyDiscountBp(catalog.unitPriceMinor, agreement.discountBp),
      priceId: catalog.id,
      priceVersion: catalog.version,
      agreementId: agreement.id,
      discountBp: agreement.discountBp,
      catalog,
    };
  }
  if (agreement && agreement.unitPriceMinor != null && agreement.currency) {
    return { source: agreement.scope, currency: agreement.currency, unitPriceMinor: agreement.unitPriceMinor, priceId: null, priceVersion: null, agreementId: agreement.id, catalog };
  }
  if (!catalog) return null;
  return { source: "catalog", currency: catalog.currency, unitPriceMinor: catalog.unitPriceMinor, priceId: catalog.id, priceVersion: catalog.version, agreementId: null, catalog };
}

// ---------------------------------------------------------------------------
// Duplicate protection
// ---------------------------------------------------------------------------

export type BillingFrequency = "once" | "monthly" | "per_production" | "on_demand";

export interface DedupePlan {
  /** Exact key, unique among ACTIVE charges (database partial unique index). null = no key. */
  key: string | null;
  /** Advisory-lock key: serialises concurrent creation for the same concept + target. */
  lockKey: string | null;
  /** Periodic concepts: active charges of the same concept and barrel must not overlap in period. */
  checkPeriodOverlap: boolean;
  /** Human reason when the charge cannot be deduplicated as requested. */
  error?: string;
}

/**
 * How a charge is protected against duplicates, by billing frequency:
 *  - once: one active charge per concept and barrel (e.g. the barrel itself).
 *  - per_production: one per concept and wine production (wine, bottles, corks, bottling…).
 *  - monthly: periods (start..end) of the same concept and barrel must not overlap.
 *  - on_demand / no concept: no automatic protection (extras, custom concepts, opening balances).
 */
export function dedupePlan(c: {
  conceptKey: string | null;
  frequency: string | null;
  barrelId: string | null;
  productionId: string | null;
  periodStart: IsoDate | null;
  periodEnd: IsoDate | null;
}): DedupePlan {
  const none: DedupePlan = { key: null, lockKey: null, checkPeriodOverlap: false };
  if (!c.conceptKey || !c.frequency) return none;
  switch (c.frequency) {
    case "once":
      if (!c.barrelId) return { ...none, error: "Este concepto se cobra una sola vez por barrica: elegí la barrica." };
      return { key: `${c.conceptKey}:barrel:${c.barrelId}`, lockKey: `${c.conceptKey}:barrel:${c.barrelId}`, checkPeriodOverlap: false };
    case "per_production":
      if (!c.productionId) return { ...none, error: "Este concepto se cobra por vino: elegí la producción." };
      return { key: `${c.conceptKey}:production:${c.productionId}`, lockKey: `${c.conceptKey}:production:${c.productionId}`, checkPeriodOverlap: false };
    case "monthly":
      if (!c.barrelId) return { ...none, error: "Este concepto es periódico por barrica: elegí la barrica." };
      if (!c.periodStart || !c.periodEnd || c.periodEnd < c.periodStart) return { ...none, error: "Indicá el período (desde / hasta) que cubre este cargo." };
      return { key: `${c.conceptKey}:barrel:${c.barrelId}:${c.periodStart}:${c.periodEnd}`, lockKey: `${c.conceptKey}:barrel:${c.barrelId}`, checkPeriodOverlap: true };
    default:
      return none;
  }
}

export function periodsOverlap(a: { start: IsoDate; end: IsoDate }, b: { start: IsoDate; end: IsoDate }): boolean {
  return a.start <= b.end && b.start <= a.end;
}

/** Calendar-year period for annual maintenance: 12 months starting on the given month. */
export function yearPeriod(year: number, startMonth = 1): { start: IsoDate; end: IsoDate; months: number; label: string } {
  const start = `${year}-${String(startMonth).padStart(2, "0")}-01`;
  const endExclusive = addMonths(start, 12);
  const [y, m, d] = endExclusive.split("-").map(Number);
  const end = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  return { start, end, months: 12, label: startMonth === 1 ? `Año ${year}` : `${start.slice(0, 7)} a ${end.slice(0, 7)}` };
}

// ---------------------------------------------------------------------------
// Building obligations from a charge: owner shares x installments
// ---------------------------------------------------------------------------

export interface ShareInput {
  ownerId: string;
  /** Hundredths of a percent (2500 = 25 %). Use either percent or fixedMinor for ALL shares. */
  percent?: number;
  fixedMinor?: number;
}

export interface InstallmentPlan {
  count: number;
  /** Hundredths of a percent per installment, adding up to 10000; empty = equal parts. */
  percents?: number[];
  firstDueDate: IsoDate | null;
  intervalMonths: number;
}

export interface PlannedObligation {
  ownerId: string;
  sharePercent: number | null;
  installmentNo: number;
  installmentCount: number;
  originalMinor: number;
  discountMinor: number;
  amountMinor: number;
  dueDate: IsoDate | null;
}

export class FinanceRuleError extends Error {}

/**
 * Splits a charge into obligations. Invariants (also enforced by the database): every part is >= 0,
 * the parts' original amounts add up to the charge's original, the discounts to its discount, so the
 * owners' combined obligations equal the charge total exactly. No equal split is ever assumed: shares
 * must be given explicitly (a single owner = 100 %).
 */
export function planObligations(charge: { originalMinor: number; discountMinor: number }, shares: ShareInput[], plan: InstallmentPlan): PlannedObligation[] {
  if (shares.length === 0) throw new FinanceRuleError("Indicá quién es responsable del cargo.");
  if (new Set(shares.map((s) => s.ownerId)).size !== shares.length) throw new FinanceRuleError("Un cliente aparece dos veces en el reparto.");
  if (charge.discountMinor < 0 || charge.discountMinor > charge.originalMinor) throw new FinanceRuleError("El descuento no puede superar el importe.");
  const total = charge.originalMinor - charge.discountMinor;

  let weights: number[];
  let percents: (number | null)[];
  const fixed = shares.every((s) => s.fixedMinor !== undefined);
  if (fixed) {
    const sum = shares.reduce((a, s) => a + (s.fixedMinor ?? 0), 0);
    if (shares.some((s) => !Number.isInteger(s.fixedMinor) || s.fixedMinor! < 0)) throw new FinanceRuleError("Importes de reparto inválidos.");
    if (sum !== total) throw new FinanceRuleError("La suma de los importes por cliente debe ser igual al total del cargo.");
    weights = shares.map((s) => s.fixedMinor!);
    percents = shares.map(() => null);
    if (total === 0) weights = shares.map(() => 1);
  } else {
    if (shares.some((s) => !Number.isInteger(s.percent) || s.percent! <= 0)) throw new FinanceRuleError("Porcentajes de reparto inválidos.");
    if (shares.reduce((a, s) => a + s.percent!, 0) !== 10000) throw new FinanceRuleError("Los porcentajes de reparto deben sumar 100 %.");
    weights = shares.map((s) => s.percent!);
    percents = shares.map((s) => s.percent!);
  }

  const count = plan.count;
  if (!Number.isInteger(count) || count < 1 || count > 60) throw new FinanceRuleError("Cantidad de cuotas inválida (1 a 60).");
  const instWeights = plan.percents && plan.percents.length ? plan.percents : Array.from({ length: count }, () => 1);
  if (instWeights.length !== count) throw new FinanceRuleError("Los porcentajes de las cuotas no coinciden con la cantidad de cuotas.");
  if (plan.percents && plan.percents.length && plan.percents.reduce((a, b) => a + b, 0) !== 10000) throw new FinanceRuleError("Los porcentajes de las cuotas deben sumar 100 %.");

  let origShares: number[];
  let discShares: number[];
  if (fixed) {
    // Net amounts are exactly what was typed; the discount is spread in the same proportion.
    discShares = splitByWeights(charge.discountMinor, weights);
    origShares = shares.map((s, i) => s.fixedMinor! + discShares[i]);
  } else {
    origShares = splitByWeights(charge.originalMinor, weights);
    discShares = splitByWeights(charge.discountMinor, weights);
  }

  const out: PlannedObligation[] = [];
  shares.forEach((s, i) => {
    const origParts = splitByWeights(origShares[i], instWeights);
    const discParts = splitByWeights(discShares[i], instWeights);
    for (let k = 0; k < count; k++) {
      const due = plan.firstDueDate ? addMonths(plan.firstDueDate, k * Math.max(0, plan.intervalMonths)) : null;
      // Keep each installment's discount <= its original.
      const disc = Math.min(discParts[k], origParts[k]);
      if (disc !== discParts[k] && k + 1 < count) discParts[k + 1] += discParts[k] - disc;
      out.push({
        ownerId: s.ownerId,
        sharePercent: percents[i],
        installmentNo: k + 1,
        installmentCount: count,
        originalMinor: origParts[k],
        discountMinor: disc,
        amountMinor: origParts[k] - disc,
        dueDate: due,
      });
    }
  });
  const sumOrig = out.reduce((a, o) => a + o.originalMinor, 0);
  const sumDisc = out.reduce((a, o) => a + o.discountMinor, 0);
  if (sumOrig !== charge.originalMinor || sumDisc !== charge.discountMinor) throw new FinanceRuleError("No se pudo repartir el cargo sin diferencias de redondeo.");
  return out;
}

/** Totals of one charge line: quantity x unit price, minus discount. */
export function chargeLine(qtyMilli: number, unitPriceMinor: number, discountMinor: number) {
  const originalMinor = lineTotal(qtyMilli, unitPriceMinor);
  if (discountMinor < 0) throw new FinanceRuleError("El descuento no puede ser negativo.");
  if (discountMinor > originalMinor) throw new FinanceRuleError("El descuento no puede superar el importe.");
  return { originalMinor, discountMinor, totalMinor: originalMinor - discountMinor };
}

// ---------------------------------------------------------------------------
// Payment allocation
// ---------------------------------------------------------------------------

export interface OpenObligation {
  id: string;
  currency: string;
  outstanding: number;
  dueDate: IsoDate | null;
  createdAt: string;
  state: ObligationState;
}

/**
 * Suggested allocation: oldest eligible obligations first (by due date, undated last, then creation),
 * SAME currency only, confirmed (not scheduled / cancelled) only. The admin can change it.
 */
export function suggestAllocation(amountMinor: number, currency: string, open: OpenObligation[]): { obligationId: string; amountMinor: number }[] {
  const eligible = open
    .filter((o) => o.currency === currency && o.outstanding > 0 && o.state !== "scheduled" && o.state !== "cancelled")
    .sort((a, b) => (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31") || a.createdAt.localeCompare(b.createdAt));
  let left = amountMinor;
  const out: { obligationId: string; amountMinor: number }[] = [];
  for (const o of eligible) {
    if (left <= 0) break;
    const amt = Math.min(left, o.outstanding);
    out.push({ obligationId: o.id, amountMinor: amt });
    left -= amt;
  }
  return out;
}

export interface AllocationInput {
  obligationId: string;
  /** In the PAYMENT currency. */
  paymentAmountMinor: number;
  fx?: { rate: string; date: IsoDate; source: string } | null;
}

export interface ValidAllocation {
  obligationId: string;
  paymentAmountMinor: number;
  amountMinor: number;
  fx: { rate: string; date: IsoDate; source: string } | null;
}

/**
 * Validates an allocation set against the payment and the obligations' outstanding amounts:
 * - only confirmed, open obligations of the same owner (the caller passes only those);
 * - same currency, or an explicit rate + date + source (frozen on the allocation);
 * - the payment cannot be over-allocated, an obligation cannot be overpaid (the excess must stay
 *   as unallocated customer credit instead).
 */
export function validateAllocations(
  payment: { currency: string; availableMinor: number },
  rows: AllocationInput[],
  open: Map<string, OpenObligation>
): ValidAllocation[] {
  const seen = new Set<string>();
  let used = 0;
  const out: ValidAllocation[] = [];
  for (const r of rows) {
    if (!r.paymentAmountMinor) continue;
    if (!Number.isInteger(r.paymentAmountMinor) || r.paymentAmountMinor < 0) throw new FinanceRuleError("Importe de imputación inválido.");
    if (seen.has(r.obligationId)) throw new FinanceRuleError("Un concepto aparece dos veces en la imputación.");
    seen.add(r.obligationId);
    const o = open.get(r.obligationId);
    if (!o || o.state === "scheduled" || o.state === "cancelled") throw new FinanceRuleError("Solo se puede imputar a conceptos confirmados con saldo de este cliente.");
    let amount: number;
    let fx: ValidAllocation["fx"] = null;
    if (o.currency === payment.currency) {
      amount = r.paymentAmountMinor;
    } else {
      if (!r.fx || !r.fx.rate || !r.fx.date || !r.fx.source?.trim()) {
        throw new FinanceRuleError(`El pago es en ${payment.currency} y el concepto en ${o.currency}: indicá tipo de cambio, fecha y fuente o justificación.`);
      }
      amount = convertMinor(r.paymentAmountMinor, r.fx.rate);
      fx = { rate: r.fx.rate, date: r.fx.date, source: r.fx.source.trim() };
    }
    if (amount <= 0) throw new FinanceRuleError("La imputación convertida da cero.");
    if (amount > o.outstanding) throw new FinanceRuleError("Una imputación supera el saldo del concepto. El excedente queda como saldo a favor del cliente.");
    used += r.paymentAmountMinor;
    out.push({ obligationId: r.obligationId, paymentAmountMinor: r.paymentAmountMinor, amountMinor: amount, fx });
  }
  if (used > payment.availableMinor) throw new FinanceRuleError("La imputación supera el importe disponible del pago.");
  return out;
}

// ---------------------------------------------------------------------------
// Customer credit
// ---------------------------------------------------------------------------

/**
 * Unallocated credit per currency: confirmed payments minus their active allocations (in payment
 * currency) minus confirmed refunds. Pending / rejected / reversed payments never count.
 */
export function creditByCurrency(payments: { kind: string; status: string; currency: string; amountMinor: number; allocatedMinor: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of payments) {
    if (p.status !== "confirmed") continue;
    const delta = p.kind === "refund" ? -p.amountMinor : p.amountMinor - p.allocatedMinor;
    m.set(p.currency, (m.get(p.currency) ?? 0) + delta);
  }
  return m;
}

// ---------------------------------------------------------------------------
// Payment requests
// ---------------------------------------------------------------------------

export type RequestState = "draft" | "issued" | "partially_fulfilled" | "fulfilled" | "expired" | "cancelled";

export const REQUEST_STATE_LABELS: Record<RequestState, string> = {
  draft: "Borrador",
  issued: "Emitida",
  partially_fulfilled: "Cumplida en parte",
  fulfilled: "Cumplida",
  expired: "Vencida",
  cancelled: "Anulada",
};

/**
 * Derived request state from what is STILL outstanding on its obligations (capped at the requested
 * amount per item). A request never creates or cancels debt.
 */
export function requestState(
  r: { status: string; deadline: IsoDate | null; items: { requestedMinor: number; outstandingNowMinor: number }[] },
  today: IsoDate
): RequestState {
  if (r.status === "cancelled") return "cancelled";
  if (r.status === "draft") return "draft";
  const requested = r.items.reduce((a, i) => a + i.requestedMinor, 0);
  const pending = r.items.reduce((a, i) => a + Math.min(i.requestedMinor, i.outstandingNowMinor), 0);
  if (pending === 0) return "fulfilled";
  if (r.deadline && r.deadline < today) return "expired";
  if (pending < requested) return "partially_fulfilled";
  return "issued";
}

// ---------------------------------------------------------------------------
// Forecast buckets
// ---------------------------------------------------------------------------

export type Grouping = "week" | "month" | "quarter" | "year";

/** Bucket key and label for a date. Weeks are ISO weeks (Monday start). */
export function bucketOf(d: IsoDate, g: Grouping): { key: string; label: string } {
  const [y, m, day] = d.split("-").map(Number);
  if (g === "year") return { key: `${y}`, label: `${y}` };
  if (g === "quarter") {
    const q = Math.floor((m - 1) / 3) + 1;
    return { key: `${y}-Q${q}`, label: `${q}º trim. ${y}` };
  }
  if (g === "month") {
    const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("es-AR", { month: "short", year: "numeric", timeZone: "UTC" });
    return { key: `${y}-${String(m).padStart(2, "0")}`, label };
  }
  const date = new Date(Date.UTC(y, m - 1, day));
  const dow = (date.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(Date.UTC(y, m - 1, day - dow)).toISOString().slice(0, 10);
  const [, mm, dd] = monday.split("-");
  return { key: monday, label: `Semana del ${Number(dd)}/${Number(mm)}/${monday.slice(0, 4)}` };
}

/** Default quantity of a concept for a context (barrel liters, bottle count…), in milli units. */
export function defaultQuantityMilli(
  concept: { quantitySource: string; defaultQuantityMilli: number | null },
  ctx: { productionLiters?: number | null; bottles?: number | null }
): number {
  if (concept.quantitySource === "production_liters" && ctx.productionLiters && ctx.productionLiters > 0) return Math.round(ctx.productionLiters * 1000);
  if (concept.quantitySource === "bottling_bottles" && ctx.bottles && ctx.bottles > 0) return ctx.bottles * 1000;
  return concept.defaultQuantityMilli ?? 1000;
}
