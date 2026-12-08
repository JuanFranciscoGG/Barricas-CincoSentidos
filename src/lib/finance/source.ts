import "server-only";
import { prisma } from "@/lib/prisma";
import { DEMO_SCENARIOS, demoLedger, isDemoScenario } from "./fixtures";
import { getSetting, loadObligations, loadPayments, loadRequests } from "./queries";
import type { ChargeRecord, IsoDate, Ledger, PaymentRecord } from "./types";

/**
 * The single seam between the "Mi cuenta" panel and wherever the financial data
 * lives. This phase ships two implementations:
 *
 *  - `notConnected` (default, and the ONLY one allowed in production): no data
 *    source exists yet, so every barrel is "not loaded".
 *  - `demo`: fictional fixtures for development (FINANCE_SOURCE=demo, never in
 *    production builds).
 *
 *  - `database` (the real one): the "Finanzas y cobranzas" module's records
 *    for this barrel. Selected with FINANCE_SOURCE=database.
 *
 * What the database source NEVER sends to the customer: internal notes, price
 * sources, catalog versions, concepts marked not visible, cancelled charges,
 * unverified payment amounts as "paid", or anything from another barrel.
 */
export interface LedgerRequest {
  barrelId: string;
  barrelNumber: string;
  /** This barrel's productions (WineProject ids), current first. */
  productionIds: string[];
  today: IsoDate;
  /** Dev only; ignored by real sources. */
  demoScenario?: string | null;
}

export interface FinanceSource {
  readonly id: string;
  readonly demo: boolean;
  /** null = no information for this barrel (never "zero balance"). */
  getLedger(req: LedgerRequest): Promise<Ledger | null>;
}

const notConnected: FinanceSource = {
  id: "none",
  demo: false,
  async getLedger() {
    return null;
  },
};

const demo: FinanceSource = {
  id: "demo",
  demo: true,
  async getLedger(req) {
    const scenario = isDemoScenario(req.demoScenario) ? req.demoScenario : "completa";
    return demoLedger(scenario, { today: req.today, productionIds: req.productionIds });
  },
};

/** The barrel's records from the finance module. null = nothing registered yet ("not loaded"). */
const database: FinanceSource = {
  id: "database",
  demo: false,
  async getLedger(req) {
    const owners = await prisma.barrelOwnership.findMany({ where: { barrelId: req.barrelId, endedAt: null }, select: { ownerId: true } });
    const ownerIds = owners.map((o) => o.ownerId);
    const [obligations, payments, requests, reports, instructions] = await Promise.all([
      loadObligations({ status: { not: "cancelled" }, charge: { barrelId: req.barrelId, status: "active", OR: [{ conceptId: null }, { concept: { customerVisible: true } }] } }, req.today),
      ownerIds.length ? loadPayments({ ownerId: { in: ownerIds }, status: "confirmed", kind: "payment" }) : Promise.resolve([]),
      ownerIds.length ? loadRequests({ ownerId: { in: ownerIds }, status: { in: ["issued"] } }, req.today) : Promise.resolve([]),
      prisma.finPayment.findMany({ where: { barrelId: req.barrelId, source: "customer_report", status: "pending" }, orderBy: { createdAt: "desc" }, select: { id: true, date: true, amountMinor: true, currency: true, infoRequested: true } }),
      getSetting("payment_instructions"),
    ]);
    const live = obligations.filter((o) => o.state !== "cancelled" && o.final > 0);
    const ids = new Set(live.map((o) => o.id));
    const label = (o: (typeof live)[number]) => (o.installmentCount > 1 ? `${o.label} (cuota ${o.installmentNo} de ${o.installmentCount})` : o.label);
    const labelById = new Map(live.map((o) => [o.id, [label(o), o.periodLabel ?? o.productionLabel].filter(Boolean).join(" · ")]));

    const charges: ChargeRecord[] = live.map((o) => ({
      id: o.id,
      concept: { key: o.conceptKey ?? o.label, label: label(o) },
      description: o.customerNotes ?? o.description,
      period: o.periodLabel ? { label: o.periodLabel } : null,
      amount: o.final,
      currency: o.currency,
      issueDate: o.issueDate,
      dueDate: o.dueDate,
      productionId: o.productionId,
      // One obligation = one owner's share: individual (withheld on shared barrels, see compute.ts).
      responsibility: { kind: "owners", ownerIds: [o.ownerId] },
      reportedPaidAmount: Math.min(o.paid, o.final),
      scheduled: o.state === "scheduled",
    }));
    const paymentRecords: PaymentRecord[] = payments
      .filter((p) => p.allocations.some((a) => !a.reversed && ids.has(a.obligationId)))
      .map((p) => ({
        id: p.id,
        date: p.date,
        amount: p.amountMinor,
        currency: p.currency,
        method: p.methodLabel,
        reference: p.reference,
        source: "database",
        allocations: [], // paid figures come exact per charge (reportedPaidAmount), including cross-currency allocations
        appliedTo: [...new Set(p.allocations.filter((a) => !a.reversed && ids.has(a.obligationId)).map((a) => labelById.get(a.obligationId)!))],
        responsibility: { kind: "owners", ownerIds: [p.ownerId] },
      }));
    const activeRequests = requests
      .filter((r) => (r.state === "issued" || r.state === "partially_fulfilled") && r.items.some((i) => ids.has(i.obligationId)))
      .map((r) => ({ id: r.id, currency: r.currency, amount: r.amountMinor, pending: r.pendingMinor, deadline: r.deadline, items: r.items.map((i) => labelById.get(i.obligationId) ?? i.label), message: r.message, responsibility: { kind: "owners" as const, ownerIds: [r.ownerId] } }));

    if (!charges.length && !paymentRecords.length && !reports.length) return null;
    return {
      asOf: req.today,
      charges,
      payments: paymentRecords,
      extras: {
        requests: activeRequests,
        // Reported through this barrel's own PIN: shown to the barrel, without who reported it.
        pendingReports: reports.map((r) => ({ id: r.id, date: r.date.toISOString().slice(0, 10), amount: Number(r.amountMinor), currency: r.currency, status: r.infoRequested ? "needs_info" : "pending" })),
        instructions,
      },
    };
  },
};

function demoAllowed() {
  return process.env.FINANCE_SOURCE === "demo" && process.env.NODE_ENV !== "production";
}

export function getFinanceSource(): FinanceSource {
  if (demoAllowed()) return demo;
  if (process.env.FINANCE_SOURCE === "demo") console.warn("FINANCE_SOURCE=demo is ignored in production: demo data is never shown to customers.");
  if (process.env.FINANCE_SOURCE === "database") return database;
  return notConnected;
}

/** Scenario picker for development only; empty everywhere else. */
export function financeDemoScenarios(): { key: string; label: string }[] {
  return demoAllowed() ? DEMO_SCENARIOS.map((s) => ({ key: s.key, label: s.label })) : [];
}
