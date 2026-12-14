"use server";

import { revalidatePath } from "next/cache";
import { requireStaffSession } from "@/lib/auth-guard";
import type { Actor } from "@/lib/owners/service";
import { can, type FinancePermission } from "@/lib/finance/permissions";
import * as svc from "@/lib/finance/service";
import { AlreadyDone, FinanceError } from "@/lib/finance/service";
import { FinanceRuleError, type AllocationInput, type InstallmentPlan, type ShareInput } from "@/lib/finance/rules";
import { isIsoDate, parseMoney, parsePercent, parseQuantity, type IsoDate } from "@/lib/finance/money";
import { loadObligations, type ObligationRow } from "@/lib/finance/queries";

/**
 * Staff-side finance actions. Every one re-checks the staff session AND the finance permission on the
 * server (never trusting the UI), then calls the transactional service, which validates and audits.
 */

export interface FinState {
  ok?: boolean;
  error?: string;
  notice?: string;
  /** Ids created, for follow-up navigation. */
  ids?: string[];
}

async function actor(permission: FinancePermission): Promise<Actor & { role: string }> {
  const s = await requireStaffSession();
  if (!can(s.role, permission)) throw new FinanceError("No tenés permiso para esta operación.");
  return { type: "staff", id: s.userId, name: s.name, role: s.role };
}

function message(e: unknown): string {
  if (e instanceof FinanceError || e instanceof FinanceRuleError || e instanceof AlreadyDone) return e.message;
  console.error("finance action failed", e instanceof Error ? e.message : "unknown error");
  return "No se pudo completar la operación. No se registró ningún cambio.";
}

function refresh() {
  revalidatePath("/dashboard/finanzas", "layout");
  revalidatePath("/dashboard/barrels", "layout");
}

async function run(permission: FinancePermission, fn: (a: Actor & { role: string }) => Promise<unknown>, notice: string): Promise<FinState> {
  try {
    const a = await actor(permission);
    const result = await fn(a);
    refresh();
    const ids = Array.isArray(result) ? result.map((r) => (r as { id?: string })?.id).filter(Boolean) as string[] : (result as { id?: string } | undefined)?.id ? [(result as { id: string }).id] : undefined;
    return { ok: true, notice, ids };
  } catch (e) {
    return { error: message(e) };
  }
}

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const optDate = (v: string | null | undefined): IsoDate | null => (v && isIsoDate(v) ? v : null);

// ---------------------------------------------------------------------------
// Charges (quick charge, templates, batches, opening balances)
// ---------------------------------------------------------------------------

/** One line as sent by the client forms: integers in minor / milli units, already parsed there. */
export interface ChargeLineDTO {
  kind?: "charge" | "opening_balance";
  conceptId: string | null;
  label?: string | null;
  description?: string | null;
  barrelId: string | null;
  productionId: string | null;
  periodLabel?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  qtyMilli: number;
  unitPriceMinor: number;
  currency: string;
  discountMinor: number;
  issueDate: string;
  shares: ShareInput[];
  installments: InstallmentPlan;
  estimated: boolean;
  adminNotes?: string | null;
  customerNotes?: string | null;
  templateId?: string | null;
}

export async function createChargesAction(op: { kind: "charge" | "template" | "batch" | "opening"; key: string; summary?: string }, lines: ChargeLineDTO[]): Promise<FinState> {
  return run(
    "charge",
    (a) =>
      svc.createCharges(
        op,
        lines.map((l) => ({
          ...l,
          // In the initial setup, a catalog concept is a real (historical) charge — it keeps its duplicate
          // protection, so e.g. a barrel already paid can never be charged again; only a free-text net
          // balance is an "opening_balance".
          kind: l.kind ?? (op.kind === "opening" && !l.conceptId ? "opening_balance" : "charge"),
          periodStart: optDate(l.periodStart),
          periodEnd: optDate(l.periodEnd),
          installments: { ...l.installments, firstDueDate: optDate(l.installments.firstDueDate) },
        })),
        a
      ),
    lines.length === 1 ? "Cargo registrado." : `${lines.length} cargos registrados.`
  );
}

export async function suggestPriceAction(conceptId: string, ctx: { ownerId?: string | null; barrelId?: string | null; productionId?: string | null; date: string }) {
  await actor("charge");
  const p = await svc.suggestPrice(conceptId, { ...ctx, date: isIsoDate(ctx.date) ? ctx.date : new Date().toISOString().slice(0, 10) });
  return p ? { source: p.source, currency: p.currency, unitPriceMinor: p.unitPriceMinor, catalogUnitPriceMinor: p.catalog?.unitPriceMinor ?? null, catalogCurrency: p.catalog?.currency ?? null, version: p.catalog?.version ?? null, discountBp: p.discountBp ?? null } : null;
}

export async function cancelChargeAction(chargeId: string, reason: string) {
  return run("cancel", (a) => svc.cancelCharge(chargeId, reason, a), "Cargo anulado. Queda visible en el historial.");
}

export async function confirmScheduledAction(obligationIds: string[], dueDate: string | null) {
  return run("charge", (a) => svc.confirmScheduled(obligationIds, a, optDate(dueDate)), "Concepto confirmado: desde ahora forma parte del saldo.");
}

export async function setDueDateAction(obligationId: string, dueDate: string | null, reason: string) {
  return run("charge", (a) => svc.setDueDate(obligationId, optDate(dueDate), reason, a), "Vencimiento actualizado.");
}

export async function addAdjustmentAction(_prev: FinState, fd: FormData): Promise<FinState> {
  const amount = parseMoney(str(fd, "amount"));
  if (amount === null || amount === 0) return { error: "Importe inválido." };
  const kind = str(fd, "kind") as "discount" | "surcharge" | "correction";
  const pct = str(fd, "percent");
  return run("charge", (a) => svc.addAdjustment(str(fd, "obligationId"), { kind, amountMinor: kind === "correction" && str(fd, "sign") === "-" ? -amount : amount, reason: str(fd, "reason") + (pct ? ` (${pct} %)` : "") }, a), "Ajuste registrado.");
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export type OpenObligationDTO = Pick<ObligationRow, "id" | "label" | "barrelNumber" | "productionLabel" | "periodLabel" | "currency" | "final" | "paid" | "outstanding" | "state" | "dueDate" | "installmentNo" | "installmentCount" | "createdAt" | "kind">;

export async function openObligationsAction(ownerId: string): Promise<OpenObligationDTO[]> {
  await actor("view");
  const rows = await loadObligations({ ownerId, status: "confirmed" });
  return rows
    .filter((r) => r.outstanding > 0)
    .map(({ id, label, barrelNumber, productionLabel, periodLabel, currency, final, paid, outstanding, state, dueDate, installmentNo, installmentCount, createdAt, kind }) => ({ id, label, barrelNumber, productionLabel, periodLabel, currency, final, paid, outstanding, state, dueDate, installmentNo, installmentCount, createdAt, kind }));
}

export interface PaymentDTO {
  ownerId: string;
  date: string;
  amountMinor: number;
  currency: string;
  methodId: string | null;
  reference?: string | null;
  notes?: string | null;
  allocations: AllocationInput[];
  idempotencyKey: string;
  opening?: boolean;
}

export async function registerPaymentAction(p: PaymentDTO): Promise<FinState> {
  try {
    const a = await actor("payment.register");
    const confirm = can(a.role, "payment.confirm");
    const payment = await svc.registerPayment({ ...p, confirm }, a);
    refresh();
    return { ok: true, ids: [payment.id], notice: confirm ? "Pago registrado y confirmado." : "Pago registrado. Queda a confirmar por un Administrador (todavía no cuenta como cobrado)." };
  } catch (e) {
    return { error: message(e) };
  }
}

export async function confirmPaymentAction(paymentId: string, allocations: AllocationInput[], edits?: { amountMinor?: number; date?: string; methodId?: string | null; reference?: string | null }) {
  return run("payment.confirm", (a) => svc.confirmPayment(paymentId, allocations, a, { ...edits, date: optDate(edits?.date) ?? undefined }), "Pago confirmado.");
}

export async function rejectPaymentAction(paymentId: string, reason: string) {
  return run("payment.confirm", (a) => svc.rejectPayment(paymentId, reason, a), "Pago rechazado. No afecta el saldo.");
}

export async function markPaymentAlreadyRegisteredAction(paymentId: string, matchedPaymentId: string) {
  return run("payment.confirm", (a) => svc.markPaymentAlreadyRegistered(paymentId, matchedPaymentId, a), "Listo: quedó como ya registrado. No se imputó nada y el saldo no cambia.");
}

export async function allocatePaymentAction(paymentId: string, allocations: AllocationInput[]) {
  return run("payment.confirm", (a) => svc.allocatePayment(paymentId, allocations, a), "Imputación registrada.");
}

export async function reverseAllocationAction(allocationId: string, reason: string) {
  return run("reverse", (a) => svc.reverseAllocation(allocationId, reason, a), "Imputación deshecha: el importe vuelve a quedar disponible en el pago.");
}

export async function reversePaymentAction(paymentId: string, reason: string) {
  return run("reverse", (a) => svc.reversePayment(paymentId, reason, a), "Pago revertido. Los conceptos vuelven a tener saldo.");
}

export async function refundAction(_prev: FinState, fd: FormData): Promise<FinState> {
  const amount = parseMoney(str(fd, "amount"));
  if (!amount) return { error: "Importe inválido." };
  return run(
    "reverse",
    (a) => svc.registerRefund({ ownerId: str(fd, "ownerId"), date: str(fd, "date"), amountMinor: amount, currency: str(fd, "currency"), methodId: str(fd, "methodId") || null, reference: str(fd, "reference"), reason: str(fd, "reason"), idempotencyKey: str(fd, "key") }, a),
    "Devolución registrada."
  );
}

// ---------------------------------------------------------------------------
// Payment requests
// ---------------------------------------------------------------------------

export async function createRequestAction(r: { ownerId: string; barrelId?: string | null; items: { obligationId: string; amountMinor: number }[]; deadline: string | null; instructions?: string | null; message?: string | null; issue: boolean }) {
  return run("request", (a) => svc.createPaymentRequest({ ...r, deadline: optDate(r.deadline) }, a), r.issue ? "Solicitud emitida. Compartila con el cliente." : "Borrador guardado.");
}

export async function issueRequestAction(id: string, channel: "copy" | "whatsapp" | "email_link" | null) {
  return run("request", (a) => svc.issuePaymentRequest(id, channel, a), "Solicitud marcada como emitida.");
}

export async function cancelRequestAction(id: string) {
  return run("request", (a) => svc.cancelPaymentRequest(id, a), "Solicitud anulada. La deuda no cambia.");
}

// ---------------------------------------------------------------------------
// Catalog, templates, responsibilities, notes, settings
// ---------------------------------------------------------------------------

export async function saveConceptAction(_prev: FinState, fd: FormData): Promise<FinState> {
  const qty = str(fd, "defaultQuantity");
  const qtyMilli = qty ? parseQuantity(qty) : null;
  if (qty && qtyMilli === null) return { error: "Cantidad por defecto inválida." };
  const id = str(fd, "id") || null;
  const res = await run(
    "catalog",
    (a) =>
      svc.saveConcept(
        id,
        {
          name: str(fd, "name"),
          description: str(fd, "description"),
          category: str(fd, "category"),
          unit: str(fd, "unit"),
          attachTo: str(fd, "attachTo"),
          billingFrequency: str(fd, "billingFrequency"),
          billingTrigger: str(fd, "billingTrigger"),
          quantitySource: str(fd, "quantitySource"),
          defaultQuantityMilli: qtyMilli,
          barrelType: str(fd, "barrelType"),
          productionType: str(fd, "productionType"),
          customerVisible: fd.get("customerVisible") === "on",
          internalNotes: str(fd, "internalNotes"),
          active: fd.get("active") === "on",
          sortOrder: Number(str(fd, "sortOrder")) || 0,
        },
        a
      ),
    id ? "Concepto actualizado." : "Concepto creado."
  );
  if (res.ok && !id) {
    const price = str(fd, "price");
    if (price) {
      const minor = parseMoney(price);
      const conceptId = res.ids?.[0];
      if (minor !== null && conceptId) {
        const p = await run("catalog", (a) => svc.addPriceVersion(conceptId, { currency: str(fd, "currency") || "USD", unitPriceMinor: minor, effectiveFrom: str(fd, "effectiveFrom"), note: null }, a), "Concepto creado con su precio.");
        return p.ok ? p : { ...res, error: `Concepto creado, pero el precio no: ${p.error}` };
      }
    }
  }
  return res;
}

export async function addPriceAction(_prev: FinState, fd: FormData): Promise<FinState> {
  const minor = parseMoney(str(fd, "price"));
  if (minor === null) return { error: "Precio inválido." };
  return run("catalog", (a) => svc.addPriceVersion(str(fd, "conceptId"), { currency: str(fd, "currency"), unitPriceMinor: minor, effectiveFrom: str(fd, "effectiveFrom"), note: str(fd, "note") }, a), "Nuevo precio registrado. Los cargos ya generados no cambian.");
}

export async function setAgreementAction(_prev: FinState, fd: FormData): Promise<FinState> {
  const minor = parseMoney(str(fd, "price"));
  if (minor === null) return { error: "Precio inválido." };
  const scope = str(fd, "scope") as "owner" | "barrel" | "production";
  const targetId = str(fd, `target_${scope}`);
  if (!targetId) return { error: "Elegí a quién se aplica el precio acordado." };
  return run("catalog", (a) => svc.setAgreement({ conceptId: str(fd, "conceptId"), scope, targetId, currency: str(fd, "currency"), unitPriceMinor: minor, note: str(fd, "note") }, a), "Precio acordado registrado. El catálogo general no cambia.");
}

export async function endAgreementAction(id: string) {
  return run("catalog", (a) => svc.endAgreement(id, a), "Precio especial finalizado.");
}

/** «Precios generales»: every changed price at once, each as a new version from the same date. */
export async function saveCatalogPricesAction(items: { conceptId: string; currency: string; unitPriceMinor: number }[], effectiveFrom: string, note: string): Promise<FinState> {
  if (!isIsoDate(effectiveFrom)) return { error: "Fecha de vigencia inválida." };
  if (!Array.isArray(items) || items.length > 500) return { error: "Datos inválidos." };
  return run("catalog", (a) => svc.setCatalogPrices(items, effectiveFrom, note.trim() || null, a), `${items.length === 1 ? "Precio actualizado" : `${items.length} precios actualizados`}. Los cargos ya generados no cambian.`);
}

/** «Precios especiales» of one customer: general discount + per-concept price or discount. */
export async function saveOwnerPricingAction(ownerId: string, p: { generalBp: number | null; items: svc.OwnerPricingItem[] }): Promise<FinState> {
  if (typeof ownerId !== "string" || !ownerId || !Array.isArray(p?.items) || p.items.length > 500) return { error: "Datos inválidos." };
  return run("catalog", (a) => svc.setOwnerPricing(ownerId, p, a), "Precios especiales guardados. Los cargos ya generados no cambian.");
}

export async function saveTemplateAction(id: string | null, t: { name: string; description?: string | null; appliesTo: string; active: boolean; items: svc.TemplateItemInput[] }) {
  return run("catalog", (a) => svc.saveTemplate(id, t, a), "Plantilla guardada. Los cargos ya generados con ella no cambian.");
}

export async function setResponsibilitiesAction(barrelId: string, rows: { ownerId: string; percent: string }[]) {
  const parsed = rows.map((r) => ({ ownerId: r.ownerId, percent: parsePercent(r.percent) }));
  if (parsed.some((r) => r.percent === null)) return { error: "Porcentaje inválido." } as FinState;
  return run("charge", (a) => svc.setResponsibilities(barrelId, parsed as { ownerId: string; percent: number }[], a), "Responsabilidad financiera guardada.");
}

export async function addNoteAction(_prev: FinState, fd: FormData): Promise<FinState> {
  return run("view", (a) => svc.addAccountNote(str(fd, "ownerId"), str(fd, "body"), a), "Nota agregada.");
}

export async function setInstructionsAction(_prev: FinState, fd: FormData): Promise<FinState> {
  return run("catalog", (a) => svc.setSetting("payment_instructions", str(fd, "value"), a), "Instrucciones de pago guardadas.");
}

export async function setAutoTemplatesAction(_prev: FinState, fd: FormData): Promise<FinState> {
  return run("catalog", (a) => svc.setAutoTemplates({ "1": str(fd, "slot1"), "2": str(fd, "slot2"), "4": str(fd, "slot4") }, a), "Plantillas automáticas guardadas. Se usan desde la próxima barrica o vino nuevo.");
}

export async function savePaymentMethodAction(_prev: FinState, fd: FormData): Promise<FinState> {
  return run("catalog", (a) => svc.savePaymentMethod(str(fd, "id") || null, { name: str(fd, "name"), active: str(fd, "active") !== "off", sortOrder: Number(str(fd, "sortOrder")) || 0 }, a), "Medio de pago guardado.");
}
