/**
 * Financial account ("Mi cuenta") — domain types.
 *
 * Two layers, on purpose:
 *
 *  1. RECORDS (`ChargeRecord`, `PaymentRecord`, `Ledger`): what a data source
 *     delivers. Deliberately close to "rows": the future Excel integration only
 *     has to produce these. Nothing here is persisted by this phase.
 *  2. VIEWS (`AccountView` and friends): what the customer panel renders. They
 *     are always DERIVED on the server from records (see `compute.ts`), already
 *     filtered to what the current access may see, and fully serializable.
 *
 * Amounts are integers in MINOR units (centavos / cents) to avoid floating-point
 * drift. Dates are calendar dates as "YYYY-MM-DD" strings (no time zone shift).
 * Currencies are ISO 4217 codes ("ARS", "USD", "EUR"...). Amounts in different
 * currencies are NEVER added together.
 */

/** ISO 4217 currency code. */
export type CurrencyCode = string;
/** Calendar date, "YYYY-MM-DD". */
export type IsoDate = string;

/**
 * Who a charge or payment belongs to inside a barrel.
 * - `barrel`: the barrel as a whole (every holder of the barrel PIN may see it).
 * - `owners`: one or more specific owners (`Owner.id`). Individual information:
 *   it is withheld whenever the shared barrel PIN cannot tell owners apart.
 * No splitting, percentages or shared liability is inferred from this.
 */
export type Responsibility = { kind: "barrel" } | { kind: "owners"; ownerIds: string[] };

/** A financial obligation (cargo / concepto a pagar). */
export interface ChargeRecord {
  /** Stable id from the source. Re-delivering the same id REPLACES the previous version (idempotent imports, corrections). */
  id: string;
  /** Free-form concept from the source — never a hardcoded catalogue. `key` groups, `label` is shown. */
  concept: { key: string; label: string };
  description?: string | null;
  /** Applicable period, e.g. "Mantenimiento 2027". Dates optional. */
  period?: { label: string; start?: IsoDate | null; end?: IsoDate | null } | null;
  /** Original amount owed, minor units, > 0. */
  amount: number;
  currency: CurrencyCode;
  issueDate?: IsoDate | null;
  /** Unknown due date = null: the charge is never marked overdue. */
  dueDate?: IsoDate | null;
  /** Optional link to one wine production (`WineProject.id`) of this barrel — e.g. a bottling fee. */
  productionId?: string | null;
  responsibility: Responsibility;
  /**
   * Paid total as reported by the source, for sources that track "pagado" per
   * charge without individual payment rows. Ignored when payments are allocated
   * to this charge (allocations are more precise).
   */
  reportedPaidAmount?: number | null;
  /** Voided / annulled by the winery (correction). Excluded from every view and total. */
  void?: boolean;
  /** Future estimate, not owed yet: shown apart ("gastos estimados"), never in totals or due dates. */
  scheduled?: boolean;
}

/** A payment received. */
export interface PaymentRecord {
  /** Stable id from the source (same replace semantics as charges). */
  id: string;
  date: IsoDate | null;
  /** Minor units, > 0. */
  amount: number;
  currency: CurrencyCode;
  method?: string | null;
  reference?: string | null;
  /** Where the record came from ("excel", "demo"...). Informational. */
  source?: string | null;
  /** How much of this payment applies to which charge. Empty = payment on account (not applied). Multiple payments may apply to one charge. */
  allocations: { chargeId: string; amount: number }[];
  /** Labels resolved by the source itself (database source: payments may settle charges in another currency). Overrides `allocations` for display only. */
  appliedTo?: string[];
  responsibility: Responsibility;
  void?: boolean;
}

/** Everything a source knows about ONE barrel's account. */
export interface Ledger {
  /** When the source data was last updated (shown as "Actualizado al …"). */
  asOf: IsoDate | null;
  charges: ChargeRecord[];
  payments: PaymentRecord[];
  extras?: LedgerExtras;
}

/** Collections information beyond charges and payments (database source only). */
export interface LedgerExtras {
  /** Active payment requests (issued, not fulfilled, not cancelled). */
  requests: (RequestView & { responsibility: Responsibility })[];
  /** Payments the customer reported from this barrel that the winery has not verified yet. */
  pendingReports: PendingReportView[];
  /** Payment instructions configured by the winery. */
  instructions: string | null;
}

export interface RequestView {
  id: string;
  currency: CurrencyCode;
  amount: number;
  /** What is still outstanding today of the requested items. */
  pending: number;
  deadline: IsoDate | null;
  items: string[];
  message: string | null;
}

export interface PendingReportView {
  id: string;
  date: IsoDate | null;
  amount: number;
  currency: CurrencyCode;
  /** needs_info = the winery asked for more information (it will contact the customer). */
  status: "pending" | "needs_info";
}

/** What the customer needs to report a payment (only when the database source is active). */
export interface ReportOptions {
  /** Short-lived signed grant tied to this barrel session: reporting does not ask for the PIN again. */
  grant: string;
  reporters: { id: string; name: string }[];
  methods: { id: string; name: string }[];
  currencies: CurrencyCode[];
}

// ---------------------------------------------------------------------------
// Views (customer panel)
// ---------------------------------------------------------------------------

export type ChargeStatus = "pagado" | "pendiente" | "parcial" | "vencido";

export interface ChargeView {
  id: string;
  conceptKey: string;
  conceptLabel: string;
  description: string | null;
  periodLabel: string | null;
  /** Label of the related wine production, only when it belongs to this barrel. */
  productionLabel: string | null;
  currency: CurrencyCode;
  amount: number;
  paid: number;
  outstanding: number;
  issueDate: IsoDate | null;
  dueDate: IsoDate | null;
  status: ChargeStatus;
  /** True when the charge is an individual owner's (only ever visible to a single-owner barrel). */
  individual: boolean;
}

export interface PaymentView {
  id: string;
  date: IsoDate | null;
  currency: CurrencyCode;
  amount: number;
  method: string | null;
  reference: string | null;
  /** Concept labels this payment was applied to (visible charges only). */
  appliedTo: string[];
}

/** Totals for ONE currency. Never mixed across currencies. */
export interface CurrencySummary {
  currency: CurrencyCode;
  charged: number;
  /** Paid amount applied to the visible charges. */
  paid: number;
  outstanding: number;
  overdue: number;
}

export type AccountView =
  /** No data source has information for this barrel yet. Never rendered as zero balances. */
  | { state: "not_loaded" }
  | {
      state: "loaded";
      asOf: IsoDate | null;
      /** True only for development fixtures — the panel shows a "datos ficticios" banner. */
      demo: boolean;
      summary: CurrencySummary[];
      /** Charges with something outstanding AND a known due date, chronological (overdue ones first by date). */
      upcoming: ChargeView[];
      /** Every visible charge (paid or not), for "Detalle de conceptos". */
      charges: ChargeView[];
      /** Visible payments, newest first. */
      payments: PaymentView[];
      /** Some individual owner items exist but cannot be shown with the shared barrel PIN. */
      withheldIndividualItems: boolean;
      /** Future estimates (not owed, not in totals). */
      scheduled: ChargeView[];
      requests: RequestView[];
      pendingReports: PendingReportView[];
      instructions: string | null;
      report?: ReportOptions;
    };
