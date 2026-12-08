import type { Prisma } from "@/generated/prisma/client";
import { isIsoDate } from "./money";
import type { ObligationRow, PaymentRow } from "./queries";

/**
 * Filters of the admin lists, shared by the screens and the Excel export so that an export of the
 * "filtered dataset" contains exactly the rows (and totals) the screen shows.
 */
export interface FinanceFilters {
  cliente?: string; // Owner id
  barrica?: string;
  produccion?: string;
  concepto?: string; // concept id
  moneda?: string;
  estado?: string; // obligation state, or "abiertos" (anything still owed or scheduled)
  vtoDesde?: string;
  vtoHasta?: string;
  cobroDesde?: string;
  cobroHasta?: string;
  anio?: string;
  vino?: "actual" | "historico";
}

export const FILTER_KEYS: (keyof FinanceFilters)[] = ["cliente", "barrica", "produccion", "concepto", "moneda", "estado", "vtoDesde", "vtoHasta", "cobroDesde", "cobroHasta", "anio", "vino"];

export function parseFilters(sp: Record<string, string | string[] | undefined>): FinanceFilters {
  const f: FinanceFilters = {};
  for (const k of FILTER_KEYS) {
    const v = sp[k];
    const s = (Array.isArray(v) ? v[0] : v)?.trim();
    if (s) (f as Record<string, string>)[k] = s.slice(0, 100);
  }
  for (const k of ["vtoDesde", "vtoHasta", "cobroDesde", "cobroHasta"] as const) if (f[k] && !isIsoDate(f[k])) delete f[k];
  if (f.anio && !/^\d{4}$/.test(f.anio)) delete f.anio;
  if (f.vino && f.vino !== "actual" && f.vino !== "historico") delete f.vino;
  return f;
}

export function filtersToQuery(f: FinanceFilters): string {
  const p = new URLSearchParams();
  for (const k of FILTER_KEYS) if (f[k]) p.set(k, f[k]!);
  return p.toString();
}

export function hasFilters(f: FinanceFilters) {
  return FILTER_KEYS.some((k) => Boolean(f[k]));
}

export function obligationWhere(f: FinanceFilters): Prisma.FinObligationWhereInput {
  const charge: Prisma.FinChargeWhereInput = {};
  if (f.barrica) charge.barrelId = f.barrica;
  if (f.produccion) charge.productionId = f.produccion;
  if (f.concepto) charge.conceptId = f.concepto;
  return {
    ...(f.cliente ? { ownerId: f.cliente } : {}),
    ...(f.moneda ? { currency: f.moneda } : {}),
    ...(Object.keys(charge).length ? { charge } : {}),
  };
}

/** Filters that depend on derived values (state, dates, current/historical wine). */
export function matchesObligation(r: ObligationRow, f: FinanceFilters): boolean {
  if (f.estado === "abiertos" ? !(r.outstanding > 0 && r.state !== "cancelled") : f.estado && r.state !== f.estado) return false;
  if (f.vtoDesde && (!r.dueDate || r.dueDate < f.vtoDesde)) return false;
  if (f.vtoHasta && (!r.dueDate || r.dueDate > f.vtoHasta)) return false;
  if (f.anio && !(r.dueDate ?? r.issueDate).startsWith(f.anio)) return false;
  if (f.vino === "actual" && !r.productionIsCurrent) return false;
  if (f.vino === "historico" && (!r.productionId || r.productionIsCurrent)) return false;
  return true;
}

export function paymentWhere(f: FinanceFilters): Prisma.FinPaymentWhereInput {
  const where: Prisma.FinPaymentWhereInput = {};
  if (f.cliente) where.ownerId = f.cliente;
  if (f.moneda) where.currency = f.moneda;
  const from = f.cobroDesde ?? (f.anio ? `${f.anio}-01-01` : undefined);
  const to = f.cobroHasta ?? (f.anio ? `${f.anio}-12-31` : undefined);
  if (from || to) where.date = { ...(from ? { gte: new Date(`${from}T00:00:00Z`) } : {}), ...(to ? { lte: new Date(`${to}T00:00:00Z`) } : {}) };
  return where;
}

/** A payment matches barrel / production / concept filters when one of its allocations does. */
export function matchesPayment(p: PaymentRow, f: FinanceFilters, obligationIds: Set<string> | null): boolean {
  if (!obligationIds) return true;
  return p.allocations.some((a) => obligationIds.has(a.obligationId));
}
