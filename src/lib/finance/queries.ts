/**
 * Read models for the admin screens and the exports. Every balance here is DERIVED from obligations,
 * adjustments and allocations of CONFIRMED payments — nothing reads a stored balance, and nothing
 * reads the current catalog to value an existing debt. Totals are per currency.
 */
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { dateToIso, decimalToMilli, type IsoDate } from "./money";
import { todayInArgentina } from "./compute";
import { confirmDuePeriodicObligations } from "./service";
import {
  addToTotals,
  bucketOf,
  creditByCurrency,
  obligationFigures,
  requestState,
  sortTotals,
  type CurrencyTotals,
  type Grouping,
  type ObligationState,
  type RequestState,
} from "./rules";

const n = (b: bigint | number | null | undefined) => (b === null || b === undefined ? 0 : Number(b));

export function productionLabel(p: { name: string; variety: string; vintage: number | null } | null | undefined): string | null {
  if (!p) return null;
  const name = p.name?.trim();
  const wine = `${p.variety}${p.vintage ? ` ${p.vintage}` : ""}`;
  return name && name !== p.variety ? `${name} · ${wine}` : wine;
}

export interface ObligationRow {
  id: string;
  chargeId: string;
  ownerId: string;
  ownerName: string;
  kind: string; // charge | opening_balance
  label: string;
  conceptKey: string | null;
  category: string | null;
  customerVisible: boolean;
  description: string | null;
  customerNotes: string | null;
  adminNotes: string | null;
  barrelId: string | null;
  barrelNumber: string | null;
  productionId: string | null;
  productionLabel: string | null;
  productionIsCurrent: boolean;
  periodLabel: string | null;
  currency: string;
  quantity: string;
  unitPriceMinor: number;
  chargeTotalMinor: number;
  priceSource: string;
  priceVersion: number | null;
  originalMinor: number;
  discountMinor: number;
  adjustmentsMinor: number;
  final: number;
  paid: number;
  outstanding: number;
  state: ObligationState;
  lifecycle: string;
  sharePercent: string | null;
  installmentNo: number;
  installmentCount: number;
  issueDate: IsoDate;
  dueDate: IsoDate | null;
  createdAt: string;
  cancelReason: string | null;
}

const obligationInclude = {
  owner: { select: { id: true, name: true } },
  adjustments: { select: { amountMinor: true } },
  allocations: { where: { reversedAt: null, payment: { status: "confirmed" } }, select: { amountMinor: true } },
  charge: {
    include: {
      concept: { select: { category: true, customerVisible: true } },
      barrel: { select: { id: true, number: true, projectId: true } },
      production: { select: { id: true, name: true, variety: true, vintage: true } },
    },
  },
} satisfies Prisma.FinObligationInclude;

type ObligationWithRefs = Prisma.FinObligationGetPayload<{ include: typeof obligationInclude }>;

function toRow(o: ObligationWithRefs, today: IsoDate): ObligationRow {
  const adjustmentsMinor = o.adjustments.reduce((s, a) => s + n(a.amountMinor), 0);
  const allocated = o.allocations.reduce((s, a) => s + n(a.amountMinor), 0);
  const f = obligationFigures({ status: o.status, amountMinor: n(o.amountMinor), adjustmentsMinor, allocatedMinor: allocated, dueDate: dateToIso(o.dueDate) }, today);
  const c = o.charge;
  return {
    id: o.id,
    chargeId: c.id,
    ownerId: o.ownerId,
    ownerName: o.owner.name,
    kind: c.kind,
    label: c.label,
    conceptKey: c.conceptKey,
    category: c.concept?.category ?? (c.kind === "opening_balance" ? "opening" : null),
    customerVisible: c.concept ? c.concept.customerVisible : true,
    description: c.description,
    customerNotes: c.customerNotes,
    adminNotes: c.adminNotes,
    barrelId: c.barrelId,
    barrelNumber: c.barrel?.number ?? null,
    productionId: c.productionId,
    productionLabel: productionLabel(c.production),
    productionIsCurrent: Boolean(c.productionId && c.barrel?.projectId === c.productionId),
    periodLabel: c.periodLabel,
    currency: o.currency,
    quantity: c.quantity.toString(),
    unitPriceMinor: n(c.unitPriceMinor),
    chargeTotalMinor: n(c.totalMinor),
    priceSource: c.priceSource,
    priceVersion: c.priceVersion,
    originalMinor: n(o.originalMinor),
    discountMinor: n(o.discountMinor),
    adjustmentsMinor,
    final: f.final,
    paid: f.paid,
    outstanding: f.outstanding,
    state: f.state,
    lifecycle: o.status,
    sharePercent: o.sharePercent?.toString() ?? null,
    installmentNo: o.installmentNo,
    installmentCount: o.installmentCount,
    issueDate: dateToIso(c.issueDate)!,
    dueDate: dateToIso(o.dueDate),
    createdAt: o.createdAt.toISOString(),
    cancelReason: o.cancelReason,
  };
}

export async function loadObligations(where: Prisma.FinObligationWhereInput = {}, today = todayInArgentina()): Promise<ObligationRow[]> {
  // Every screen that shows balances reads through here: recurring installments whose date has
  // arrived are confirmed first, so staff and customers never see this month's fee as "estimated".
  await confirmDuePeriodicObligations();
  const rows = await prisma.finObligation.findMany({ where, include: obligationInclude, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] });
  return rows.map((o) => toRow(o, today));
}

export function totalsOf(rows: ObligationRow[]): CurrencyTotals[] {
  const m = new Map<string, CurrencyTotals>();
  for (const r of rows) addToTotals(m, r.currency, r);
  return sortTotals(m);
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export interface PaymentRow {
  id: string;
  ownerId: string;
  ownerName: string;
  kind: string;
  status: string;
  source: string;
  date: IsoDate;
  createdAt: string;
  amountMinor: number;
  currency: string;
  methodLabel: string | null;
  reference: string | null;
  notes: string | null;
  customerNote: string | null;
  proofUrl: string | null;
  barrelNumber: string | null;
  registeredByName: string | null;
  confirmedAt: string | null;
  rejectReason: string | null;
  infoRequested: string | null;
  reversalReason: string | null;
  allocatedMinor: number;
  unallocatedMinor: number;
  allocations: { id: string; obligationId: string; label: string; barrelNumber: string | null; productionLabel: string | null; amountMinor: number; obligationCurrency: string; paymentAmountMinor: number; fxRate: string | null; fxDate: IsoDate | null; fxSource: string | null; reversed: boolean }[];
}

export async function loadPayments(where: Prisma.FinPaymentWhereInput = {}): Promise<PaymentRow[]> {
  const rows = await prisma.finPayment.findMany({
    where,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    include: {
      owner: { select: { name: true } },
      allocations: { include: { obligation: { select: { currency: true, charge: { select: { label: true, barrel: { select: { number: true } }, production: { select: { name: true, variety: true, vintage: true } } } } } } } },
    },
  });
  const barrelIds = [...new Set(rows.map((r) => r.barrelId).filter(Boolean) as string[])];
  const barrels = barrelIds.length ? await prisma.barrel.findMany({ where: { id: { in: barrelIds } }, select: { id: true, number: true } }) : [];
  const numberOf = new Map(barrels.map((b) => [b.id, b.number]));
  return rows.map((p) => {
    const active = p.allocations.filter((a) => !a.reversedAt);
    const allocated = active.reduce((s, a) => s + n(a.paymentAmountMinor), 0);
    return {
      id: p.id,
      ownerId: p.ownerId,
      ownerName: p.owner.name,
      kind: p.kind,
      status: p.status,
      source: p.source,
      date: dateToIso(p.date)!,
      createdAt: p.createdAt.toISOString(),
      amountMinor: n(p.amountMinor),
      currency: p.currency,
      methodLabel: p.methodLabel,
      reference: p.reference,
      notes: p.notes,
      customerNote: p.customerNote,
      proofUrl: p.proofUrl,
      barrelNumber: p.barrelId ? (numberOf.get(p.barrelId) ?? null) : null,
      registeredByName: p.registeredByName,
      confirmedAt: p.confirmedAt?.toISOString() ?? null,
      rejectReason: p.rejectReason,
      infoRequested: p.infoRequested,
      reversalReason: p.reversalReason,
      allocatedMinor: allocated,
      unallocatedMinor: p.status === "confirmed" && p.kind === "payment" ? n(p.amountMinor) - allocated : 0,
      allocations: p.allocations.map((a) => ({
        id: a.id,
        obligationId: a.obligationId,
        label: a.obligation.charge.label,
        barrelNumber: a.obligation.charge.barrel?.number ?? null,
        productionLabel: productionLabel(a.obligation.charge.production),
        amountMinor: n(a.amountMinor),
        obligationCurrency: a.obligation.currency,
        paymentAmountMinor: n(a.paymentAmountMinor),
        fxRate: a.fxRate?.toString() ?? null,
        fxDate: dateToIso(a.fxDate),
        fxSource: a.fxSource,
        reversed: Boolean(a.reversedAt),
      })),
    };
  });
}

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "A confirmar",
  confirmed: "Confirmado",
  rejected: "Rechazado",
  duplicate: "Ya registrado",
  reversed: "Revertido",
};
export const PAYMENT_SOURCE_LABELS: Record<string, string> = {
  admin: "Registrado por la bodega",
  customer_report: "Informado por el cliente",
  opening: "Histórico (saldo inicial)",
};

// ---------------------------------------------------------------------------
// Payment requests
// ---------------------------------------------------------------------------

export interface RequestRow {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string | null;
  ownerPhone: string | null;
  currency: string;
  amountMinor: number;
  pendingMinor: number;
  deadline: IsoDate | null;
  instructions: string | null;
  message: string | null;
  status: string;
  state: RequestState;
  shareChannel: string | null;
  issuedAt: string | null;
  createdAt: string;
  items: { obligationId: string; label: string; detail: string; requestedMinor: number; outstandingNowMinor: number }[];
}

export async function loadRequests(where: Prisma.FinPaymentRequestWhereInput = {}, today = todayInArgentina()): Promise<RequestRow[]> {
  const rows = await prisma.finPaymentRequest.findMany({ where, orderBy: { createdAt: "desc" }, include: { owner: { select: { name: true, email: true, phone: true } }, items: true } });
  const oblIds = [...new Set(rows.flatMap((r) => r.items.map((i) => i.obligationId)))];
  const obligations = oblIds.length ? await loadObligations({ id: { in: oblIds } }, today) : [];
  const byId = new Map(obligations.map((o) => [o.id, o]));
  return rows.map((r) => {
    const items = r.items.map((i) => {
      const o = byId.get(i.obligationId);
      return {
        obligationId: i.obligationId,
        label: o?.label ?? "—",
        detail: [o?.barrelNumber, o?.productionLabel ?? o?.periodLabel, o && o.installmentCount > 1 ? `cuota ${o.installmentNo}/${o.installmentCount}` : null].filter(Boolean).join(" · "),
        requestedMinor: n(i.amountMinor),
        outstandingNowMinor: o?.outstanding ?? 0,
      };
    });
    return {
      id: r.id,
      ownerId: r.ownerId,
      ownerName: r.owner.name,
      ownerEmail: r.owner.email,
      ownerPhone: r.owner.phone,
      currency: r.currency,
      amountMinor: n(r.amountMinor),
      pendingMinor: items.reduce((s, i) => s + Math.min(i.requestedMinor, i.outstandingNowMinor), 0),
      deadline: dateToIso(r.deadline),
      instructions: r.instructions,
      message: r.message,
      status: r.status,
      state: requestState({ status: r.status, deadline: dateToIso(r.deadline), items }, today),
      shareChannel: r.shareChannel,
      issuedAt: r.issuedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      items,
    };
  });
}

// ---------------------------------------------------------------------------
// Accounts (one per Owner = financially responsible customer)
// ---------------------------------------------------------------------------

export type AccountStatus = "overdue" | "outstanding" | "credit" | "clear" | "empty";
export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  overdue: "Con vencidos",
  outstanding: "Con saldo",
  credit: "Saldo a favor",
  clear: "Al día",
  empty: "Sin movimientos",
};

export interface AccountSummary {
  ownerId: string;
  name: string;
  email: string | null;
  phone: string | null;
  ownerStatus: string;
  barrels: { id: string; number: string; active: boolean }[];
  activeProductions: string[];
  totals: CurrencyTotals[];
  nextDue: { date: IsoDate; label: string } | null;
  pendingPayments: number;
  status: AccountStatus;
}

function statusOf(totals: CurrencyTotals[], hasAny: boolean): AccountStatus {
  if (!hasAny) return "empty";
  if (totals.some((t) => t.overdue > 0)) return "overdue";
  if (totals.some((t) => t.outstanding > 0)) return "outstanding";
  if (totals.some((t) => t.credit > 0)) return "credit";
  return "clear";
}

export async function loadAccounts(today = todayInArgentina()): Promise<AccountSummary[]> {
  const [owners, obligations, payments] = await Promise.all([
    prisma.owner.findMany({
      orderBy: { name: "asc" },
      include: { assignments: { include: { barrel: { select: { id: true, number: true, project: { select: { name: true, variety: true, vintage: true, status: true } } } } } } },
    }),
    loadObligations({}, today),
    prisma.finPayment.findMany({ select: { ownerId: true, kind: true, status: true, currency: true, amountMinor: true, allocations: { where: { reversedAt: null }, select: { paymentAmountMinor: true } } } }),
  ]);
  const oblBy = new Map<string, ObligationRow[]>();
  for (const o of obligations) oblBy.set(o.ownerId, [...(oblBy.get(o.ownerId) ?? []), o]);
  const payBy = new Map<string, typeof payments>();
  for (const p of payments) payBy.set(p.ownerId, [...(payBy.get(p.ownerId) ?? []), p]);

  return owners.map((o) => {
    const rows = oblBy.get(o.id) ?? [];
    const pays = payBy.get(o.id) ?? [];
    const m = new Map<string, CurrencyTotals>();
    for (const r of rows) addToTotals(m, r.currency, r);
    const credit = creditByCurrency(pays.map((p) => ({ kind: p.kind, status: p.status, currency: p.currency, amountMinor: n(p.amountMinor), allocatedMinor: p.allocations.reduce((s, a) => s + n(a.paymentAmountMinor), 0) })));
    for (const [cur, v] of credit) {
      if (v === 0) continue;
      const t = m.get(cur) ?? { currency: cur, charged: 0, paid: 0, outstanding: 0, overdue: 0, scheduled: 0, credit: 0 };
      t.credit = v;
      m.set(cur, t);
    }
    const totals = sortTotals(m);
    const next = rows.filter((r) => r.outstanding > 0 && r.dueDate && r.state !== "scheduled" && r.state !== "cancelled").sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0];
    const seen = new Set<string>();
    const barrels = o.assignments
      .filter((a) => (seen.has(a.barrelId) ? false : (seen.add(a.barrelId), true)))
      .map((a) => ({ id: a.barrel.id, number: a.barrel.number, active: !a.endedAt }));
    const activeProductions = o.assignments
      .filter((a) => !a.endedAt && a.barrel.project && a.barrel.project.status !== "delivered")
      .map((a) => `${a.barrel.number} · ${productionLabel(a.barrel.project)}`);
    return {
      ownerId: o.id,
      name: o.name,
      email: o.email,
      phone: o.phone,
      ownerStatus: o.status,
      barrels,
      activeProductions,
      totals,
      nextDue: next ? { date: next.dueDate!, label: next.label } : null,
      pendingPayments: pays.filter((p) => p.status === "pending").length,
      status: statusOf(totals, rows.length > 0 || pays.length > 0),
    };
  });
}

// ---------------------------------------------------------------------------
// Dashboard + forecast
// ---------------------------------------------------------------------------

export interface DashboardData {
  receivable: CurrencyTotals[];
  collectedAll: { currency: string; amount: number }[];
  collectedPeriod: { currency: string; amount: number }[];
  upcoming30: { currency: string; amount: number }[];
  ownersWithBalance: number;
  ownersOverdue: number;
  pendingPayments: number;
  activeRequests: number;
  nextDeadlines: ObligationRow[];
}

function sumBy<T>(rows: T[], cur: (r: T) => string, amt: (r: T) => number) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(cur(r), (m.get(cur(r)) ?? 0) + amt(r));
  return [...m.entries()].filter(([, v]) => v !== 0).map(([currency, amount]) => ({ currency, amount })).sort((a, b) => (a.currency === "USD" ? -1 : b.currency === "USD" ? 1 : a.currency.localeCompare(b.currency)));
}

/** Net collections: confirmed payments minus confirmed refunds, by payment date. */
function netCollections(payments: { kind: string; currency: string; amountMinor: bigint; date: Date }[], from?: IsoDate, to?: IsoDate) {
  return sumBy(
    payments.filter((p) => {
      const d = dateToIso(p.date)!;
      return (!from || d >= from) && (!to || d <= to);
    }),
    (p) => p.currency,
    (p) => (p.kind === "refund" ? -1 : 1) * n(p.amountMinor)
  );
}

export async function loadDashboard(period: { from: IsoDate; to: IsoDate }, today = todayInArgentina()): Promise<DashboardData> {
  const [obligations, payments, pendingPayments, requests] = await Promise.all([
    loadObligations({ status: { not: "cancelled" } }, today),
    prisma.finPayment.findMany({ where: { status: "confirmed" }, select: { kind: true, currency: true, amountMinor: true, date: true } }),
    prisma.finPayment.count({ where: { status: "pending" } }),
    loadRequests({ status: "issued" }, today),
  ]);
  const in30 = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10) + 30)).toISOString().slice(0, 10);
  const confirmedOpen = obligations.filter((o) => o.state !== "scheduled" && o.outstanding > 0);
  const owners = new Set(confirmedOpen.map((o) => o.ownerId));
  const overdueOwners = new Set(confirmedOpen.filter((o) => o.state === "overdue").map((o) => o.ownerId));
  return {
    receivable: totalsOf(obligations),
    collectedAll: netCollections(payments),
    collectedPeriod: netCollections(payments, period.from, period.to),
    upcoming30: sumBy(confirmedOpen.filter((o) => o.dueDate && o.dueDate >= today && o.dueDate <= in30), (o) => o.currency, (o) => o.outstanding),
    ownersWithBalance: owners.size,
    ownersOverdue: overdueOwners.size,
    pendingPayments,
    activeRequests: requests.filter((r) => ["issued", "partially_fulfilled", "expired"].includes(r.state)).length,
    nextDeadlines: confirmedOpen.filter((o) => o.dueDate).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)).slice(0, 12),
  };
}

export interface ForecastRow {
  key: string;
  label: string;
  currency: string;
  collected: number;
  overdue: number;
  confirmed: number;
  estimated: number;
}

/**
 * Practical collections outlook. Collected = confirmed payments by payment date. Overdue = what is
 * owed and past due (shown in the bucket of today). Confirmed = owed, due in the future. Estimated =
 * scheduled (not yet owed) obligations by their due date — never presented as guaranteed income.
 */
export async function loadForecast(g: Grouping, range: { from: IsoDate; to: IsoDate }, today = todayInArgentina()): Promise<ForecastRow[]> {
  const [obligations, payments] = await Promise.all([
    loadObligations({ status: { not: "cancelled" } }, today),
    prisma.finPayment.findMany({ where: { status: "confirmed" }, select: { kind: true, currency: true, amountMinor: true, date: true } }),
  ]);
  const m = new Map<string, ForecastRow>();
  const add = (date: IsoDate, currency: string, field: "collected" | "overdue" | "confirmed" | "estimated", amount: number) => {
    if (date < range.from || date > range.to || amount === 0) return;
    const b = bucketOf(date, g);
    const k = `${b.key}|${currency}`;
    const row = m.get(k) ?? { key: b.key, label: b.label, currency, collected: 0, overdue: 0, confirmed: 0, estimated: 0 };
    row[field] += amount;
    m.set(k, row);
  };
  for (const p of payments) add(dateToIso(p.date)!, p.currency, "collected", (p.kind === "refund" ? -1 : 1) * n(p.amountMinor));
  for (const o of obligations) {
    if (o.outstanding <= 0) continue;
    if (o.state === "scheduled") {
      if (o.dueDate) add(o.dueDate, o.currency, "estimated", o.outstanding);
    } else if (o.state === "overdue") add(today, o.currency, "overdue", o.outstanding);
    else if (o.dueDate) add(o.dueDate, o.currency, "confirmed", o.outstanding);
  }
  return [...m.values()].sort((a, b) => a.key.localeCompare(b.key) || a.currency.localeCompare(b.currency));
}

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

type AgreementDb = { id: string; conceptId: string | null; scope: string; ownerId: string | null; barrelId: string | null; productionId: string | null; currency: string | null; unitPriceMinor: bigint | null; discountBp: number | null; note: string | null; createdAt: Date };
const agreementDto = (a: AgreementDb) => ({
  id: a.id,
  conceptId: a.conceptId,
  scope: a.scope,
  ownerId: a.ownerId,
  barrelId: a.barrelId,
  productionId: a.productionId,
  currency: a.currency,
  unitPriceMinor: a.unitPriceMinor === null ? null : n(a.unitPriceMinor),
  discountBp: a.discountBp,
  allConcepts: a.conceptId === null,
  note: a.note,
  createdAt: a.createdAt.toISOString(),
});

export async function loadCatalog(today = todayInArgentina()) {
  const [concepts, general] = await Promise.all([
    prisma.finConcept.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { prices: { orderBy: { version: "desc" } }, agreements: { where: { endedAt: null }, orderBy: { createdAt: "desc" } } },
    }),
    // Customers' general discounts apply to every concept.
    prisma.finPriceAgreement.findMany({ where: { conceptId: null, endedAt: null } }),
  ]);
  const generalDto = general.map(agreementDto);
  return concepts.map((c) => {
    const prices = c.prices.map((p) => ({ id: p.id, version: p.version, currency: p.currency, unitPriceMinor: n(p.unitPriceMinor), effectiveFrom: dateToIso(p.effectiveFrom)!, note: p.note, createdAt: p.createdAt.toISOString() }));
    const current = prices.filter((p) => p.effectiveFrom <= today).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.version - a.version)[0] ?? null;
    const upcoming = prices.filter((p) => p.effectiveFrom > today);
    return {
      id: c.id,
      key: c.key,
      name: c.name,
      description: c.description,
      category: c.category,
      unit: c.unit,
      attachTo: c.attachTo,
      billingFrequency: c.billingFrequency,
      billingTrigger: c.billingTrigger,
      quantitySource: c.quantitySource,
      defaultQuantityMilli: c.defaultQuantity === null ? null : decimalToMilli(c.defaultQuantity.toString()),
      barrelType: c.barrelType,
      productionType: c.productionType,
      customerVisible: c.customerVisible,
      internalNotes: c.internalNotes,
      active: c.active,
      sortOrder: c.sortOrder,
      current,
      upcoming,
      prices,
      /** Rules of this concept, plus every customer's general discount (allConcepts). */
      agreements: [...c.agreements.map(agreementDto), ...generalDto],
    };
  });
}
export type CatalogConcept = Awaited<ReturnType<typeof loadCatalog>>[number];

/** Customers that have special prices, with how many rules each. */
export async function loadOwnersWithSpecialPrices() {
  const rows = await prisma.finPriceAgreement.findMany({ where: { scope: "owner", endedAt: null }, select: { ownerId: true, conceptId: true, discountBp: true } });
  const by = new Map<string, { rules: number; generalBp: number | null }>();
  for (const r of rows) {
    const e = by.get(r.ownerId!) ?? { rules: 0, generalBp: null };
    if (r.conceptId === null) e.generalBp = r.discountBp;
    else e.rules++;
    by.set(r.ownerId!, e);
  }
  const owners = await prisma.owner.findMany({ where: { id: { in: [...by.keys()] } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  return owners.map((o) => ({ ...o, ...by.get(o.id)! }));
}

/** One customer's special prices (owner scope only). */
export async function loadOwnerPricing(ownerId: string) {
  const rows = await prisma.finPriceAgreement.findMany({ where: { scope: "owner", ownerId, endedAt: null } });
  return {
    generalBp: rows.find((r) => r.conceptId === null)?.discountBp ?? null,
    items: rows.filter((r) => r.conceptId !== null).map((r) => ({ conceptId: r.conceptId!, currency: r.currency, unitPriceMinor: r.unitPriceMinor === null ? null : n(r.unitPriceMinor), discountBp: r.discountBp })),
  };
}

export async function getSetting(key: string): Promise<string | null> {
  const s = await prisma.finSetting.findUnique({ where: { key } });
  return s?.value?.trim() ? s.value : null;
}

/** Owners with their barrels and each barrel's productions and default responsibility (for forms). */
export async function loadEntryContext() {
  const [owners, barrels, concepts, methods] = await Promise.all([
    prisma.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, status: true, email: true, assignments: { where: { endedAt: null }, select: { barrel: { select: { number: true } } } } } }),
    prisma.barrel.findMany({
      orderBy: { number: "asc" },
      select: {
        id: true,
        number: true,
        type: true,
        volumeLiters: true,
        projectId: true,
        ownerships: { select: { ownerId: true, endedAt: true, owner: { select: { name: true } } } },
        finResponsibilities: { select: { ownerId: true, percent: true } },
        productions: {
          orderBy: [{ startDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
          select: { id: true, name: true, variety: true, vintage: true, volumeLiters: true, status: true, bottling: { orderBy: [{ bottlingDate: "desc" }, { createdAt: "desc" }], take: 1, select: { bottleCount: true, bottleCountEstimated: true } } },
        },
      },
    }),
    loadCatalog(),
    prisma.finPaymentMethod.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  return {
    owners: owners.map((o) => ({
      id: o.id,
      name: o.name,
      status: o.status,
      /** Searchable small print: barrels and email. */
      hint: [o.assignments.map((w) => w.barrel.number).join(", "), o.email].filter(Boolean).join(" · "),
    })),
    barrels: barrels.map((b) => ({
      id: b.id,
      number: b.number,
      type: b.type,
      volumeLiters: b.volumeLiters,
      currentProductionId: b.projectId,
      owners: b.ownerships.map((o) => ({ ownerId: o.ownerId, name: o.owner.name, active: !o.endedAt })),
      responsibility: b.finResponsibilities.map((r) => ({ ownerId: r.ownerId, percent: Math.round(Number(r.percent.toString()) * 100) })),
      productions: b.productions.map((p) => ({
        id: p.id,
        label: productionLabel(p)!,
        current: p.id === b.projectId,
        liters: p.volumeLiters,
        bottles: p.bottling[0]?.bottleCount ?? null,
        bottlesEstimated: p.bottling[0]?.bottleCountEstimated ?? false,
      })),
    })),
    concepts: concepts.filter((c) => c.active),
    methods,
  };
}
export type EntryContext = Awaited<ReturnType<typeof loadEntryContext>>;

/** Active charges' duplicate keys and periods, to flag duplicates in previews before submitting. */
export async function loadExistingCharges(where: Prisma.FinChargeWhereInput = {}) {
  const rows = await prisma.finCharge.findMany({
    where: { ...where, status: "active" },
    select: { dedupeKey: true, conceptId: true, barrelId: true, periodStart: true, periodEnd: true, periodLabel: true },
  });
  return {
    keys: rows.map((r) => r.dedupeKey).filter(Boolean) as string[],
    periods: rows.filter((r) => r.periodStart && r.periodEnd && r.conceptId && r.barrelId).map((r) => ({ conceptId: r.conceptId!, barrelId: r.barrelId!, start: dateToIso(r.periodStart)!, end: dateToIso(r.periodEnd)!, label: r.periodLabel })),
  };
}
export type ExistingCharges = Awaited<ReturnType<typeof loadExistingCharges>>;
