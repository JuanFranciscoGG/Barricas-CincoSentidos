/**
 * Pure derivation of the customer's account view from source records.
 * No database, no I/O — fully unit-tested (compute.test.ts).
 *
 * Rules (only what the business has confirmed; nothing invented):
 * - Paid per charge = sum of payment allocations to it in the SAME currency;
 *   without allocations, the source's `reportedPaidAmount`; otherwise 0.
 * - Status: nothing outstanding → "pagado"; outstanding and a KNOWN due date
 *   before today → "vencido"; something paid → "parcial"; else "pendiente".
 *   An unknown due date is never overdue.
 * - No interest, penalties, automatic charges or price adjustments.
 * - Totals are per currency, never converted or added across currencies.
 * - No records at all (ledger null) → "not_loaded", never "al día".
 * - Individual owner items are only visible when the barrel has exactly one
 *   active owner and the item is that owner's: the barrel PIN is shared and
 *   does not identify which co-owner is looking.
 */
import type {
  AccountView,
  ChargeRecord,
  ChargeStatus,
  ChargeView,
  CurrencySummary,
  IsoDate,
  Ledger,
  PaymentRecord,
  PaymentView,
  Responsibility,
} from "./types";

export interface AccessScope {
  /** Owner ids with an ACTIVE assignment on this barrel (from authorizeBarrel). */
  activeOwnerIds: string[];
}

export interface ComputeOptions {
  /** "Today" as YYYY-MM-DD in the winery's time zone (see `todayInArgentina`). */
  today: IsoDate;
  scope: AccessScope;
  /** Labels for this barrel's productions; ids not in the map are not labelled. */
  productionLabels?: Record<string, string>;
  demo?: boolean;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;

/** Today's calendar date in Argentina (the winery's reference for due dates). */
export function todayInArgentina(now = new Date()): IsoDate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function validDate(d: string | null | undefined): IsoDate | null {
  return d && DATE_RE.test(d) ? d : null;
}

function validAmount(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n > 0;
}

/** Can the current (shared-PIN) access see an item with this responsibility? */
export function isVisible(resp: Responsibility, scope: AccessScope): boolean {
  if (resp.kind === "barrel") return true;
  const owners = new Set(resp.ownerIds);
  return scope.activeOwnerIds.length === 1 && owners.size === 1 && owners.has(scope.activeOwnerIds[0]);
}

/** Last version of each id wins (re-imports and corrections replace, never duplicate). */
function dedupe<T extends { id: string }>(rows: T[]): T[] {
  const byId = new Map<string, T>();
  for (const r of rows) byId.set(r.id, r);
  return [...byId.values()];
}

/** Drops malformed rows instead of showing wrong numbers. */
function isWellFormedCharge(c: ChargeRecord): boolean {
  return Boolean(c.id) && validAmount(c.amount) && CURRENCY_RE.test(c.currency) && Boolean(c.concept?.label);
}
function isWellFormedPayment(p: PaymentRecord): boolean {
  return Boolean(p.id) && validAmount(p.amount) && CURRENCY_RE.test(p.currency);
}

export function chargeStatus(amount: number, paid: number, dueDate: IsoDate | null, today: IsoDate): ChargeStatus {
  const outstanding = Math.max(0, amount - paid);
  if (outstanding === 0) return "pagado";
  if (dueDate && dueDate < today) return "vencido";
  if (paid > 0) return "parcial";
  return "pendiente";
}

/**
 * Builds the account view. `ledger === null` means the source has no data for
 * this barrel: the panel must say so, not show zeros.
 */
export function computeAccountView(ledger: Ledger | null, opts: ComputeOptions): AccountView {
  if (!ledger) return { state: "not_loaded" };

  const charges = dedupe(ledger.charges).filter((c) => !c.void && isWellFormedCharge(c));
  const payments = dedupe(ledger.payments).filter((p) => !p.void && isWellFormedPayment(p));
  const chargeById = new Map(charges.map((c) => [c.id, c]));

  // Applied amounts are computed from ALL payments (an individual payment can settle a
  // barrel-level charge); only the payment rows themselves are filtered by visibility.
  const allocated = new Map<string, number>();
  for (const p of payments) {
    let remaining = p.amount;
    for (const a of p.allocations ?? []) {
      const c = chargeById.get(a.chargeId);
      if (!c || c.currency !== p.currency || !validAmount(a.amount)) continue; // never cross currencies
      const amt = Math.min(a.amount, remaining); // a payment cannot apply more than it is worth
      if (amt <= 0) break;
      remaining -= amt;
      allocated.set(c.id, (allocated.get(c.id) ?? 0) + amt);
    }
  }

  const visibleAll = charges.filter((c) => isVisible(c.responsibility, opts.scope));
  const visibleCharges = visibleAll.filter((c) => !c.scheduled);
  const visiblePayments = payments.filter((p) => isVisible(p.responsibility, opts.scope));
  const withheld = visibleAll.length < charges.length || visiblePayments.length < payments.length;

  const toView = (c: ChargeRecord): ChargeView => {
    const hasAllocations = allocated.has(c.id);
    const rawPaid = hasAllocations ? allocated.get(c.id)! : Number.isInteger(c.reportedPaidAmount) && c.reportedPaidAmount! > 0 ? c.reportedPaidAmount! : 0;
    const paid = Math.min(rawPaid, c.amount);
    const dueDate = validDate(c.dueDate);
    return {
      id: c.id,
      conceptKey: c.concept.key || c.concept.label,
      conceptLabel: c.concept.label,
      description: c.description?.trim() || null,
      periodLabel: c.period?.label?.trim() || null,
      productionLabel: c.productionId ? (opts.productionLabels?.[c.productionId] ?? null) : null,
      currency: c.currency,
      amount: c.amount,
      paid,
      outstanding: c.amount - paid,
      issueDate: validDate(c.issueDate),
      dueDate,
      status: chargeStatus(c.amount, paid, dueDate, opts.today),
      individual: c.responsibility.kind === "owners",
    };
  };
  const views: ChargeView[] = visibleCharges.map(toView);
  const scheduled: ChargeView[] = visibleAll.filter((c) => c.scheduled).map((c) => ({ ...toView(c), status: "pendiente" as const }));

  // Detail order: by due date (unknown last), then issue date, then concept.
  const byDate = (a: ChargeView, b: ChargeView) =>
    (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31") ||
    (a.issueDate ?? "9999-12-31").localeCompare(b.issueDate ?? "9999-12-31") ||
    a.conceptLabel.localeCompare(b.conceptLabel, "es");
  views.sort(byDate);
  scheduled.sort(byDate);

  const upcoming = views.filter((v) => v.outstanding > 0 && v.dueDate).sort(byDate);

  const summary = new Map<string, CurrencySummary>();
  for (const v of views) {
    const s = summary.get(v.currency) ?? { currency: v.currency, charged: 0, paid: 0, outstanding: 0, overdue: 0 };
    s.charged += v.amount;
    s.paid += v.paid;
    s.outstanding += v.outstanding;
    if (v.status === "vencido") s.overdue += v.outstanding;
    summary.set(v.currency, s);
  }

  // Period or wine disambiguates repeated concepts ("Embotellado · Malbec 2023").
  const labelById = new Map(views.map((v) => [v.id, [v.conceptLabel, v.periodLabel ?? v.productionLabel].filter(Boolean).join(" · ")]));
  const paymentViews: PaymentView[] = visiblePayments
    .map((p) => ({
      id: p.id,
      date: validDate(p.date),
      currency: p.currency,
      amount: p.amount,
      method: p.method?.trim() || null,
      reference: p.reference?.trim() || null,
      appliedTo: p.appliedTo ?? [...new Set((p.allocations ?? []).map((a) => labelById.get(a.chargeId)).filter((l): l is string => Boolean(l)))],
    }))
    .sort((a, b) => (b.date ?? "0000-00-00").localeCompare(a.date ?? "0000-00-00"));

  return {
    state: "loaded",
    asOf: validDate(ledger.asOf),
    demo: Boolean(opts.demo),
    summary: [...summary.values()],
    upcoming,
    charges: views,
    payments: paymentViews,
    withheldIndividualItems: withheld || Boolean(ledger.extras?.requests.some((r) => !isVisible(r.responsibility, opts.scope))),
    scheduled,
    requests: (ledger.extras?.requests ?? []).filter((r) => isVisible(r.responsibility, opts.scope)).map((r) => ({ id: r.id, currency: r.currency, amount: r.amount, pending: r.pending, deadline: r.deadline, items: r.items, message: r.message })),
    pendingReports: ledger.extras?.pendingReports ?? [],
    instructions: ledger.extras?.instructions ?? null,
  };
}
