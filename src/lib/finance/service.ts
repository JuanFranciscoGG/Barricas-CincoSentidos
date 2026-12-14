/**
 * Finanzas y cobranzas — every write. Each public function:
 *  - runs in ONE database transaction (all or nothing) and writes its audit entry inside it;
 *  - validates amounts, currencies, owner / barrel / production consistency on the server;
 *  - never edits or deletes a confirmed financial fact: it cancels, adjusts or reverses instead.
 * Permissions are checked by the callers (src/lib/actions/finance.ts) with src/lib/finance/permissions.ts.
 */
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { Actor } from "@/lib/owners/service";
import { dateToIso, decimalToMilli, isIsoDate, isoToDate, milliToDecimal, type IsoDate } from "./money";
import {
  chargeLine,
  dedupePlan,
  FinanceRuleError,
  obligationFigures,
  periodsOverlap,
  planObligations,
  resolvePrice,
  type Agreement,
  validateAllocations,
  type AllocationInput,
  type InstallmentPlan,
  type OpenObligation,
  type ShareInput,
} from "./rules";
import { todayInArgentina } from "./compute";

type Tx = Prisma.TransactionClient;

export class FinanceError extends Error {}

const CURRENCY_RE = /^[A-Z]{3}$/;
export const SUPPORTED_CURRENCIES = ["USD", "ARS", "EUR"] as const;

function assertCurrency(c: string) {
  if (!CURRENCY_RE.test(c)) throw new FinanceError("Moneda inválida.");
}
function assertDate(d: string | null | undefined, label: string): asserts d is IsoDate {
  if (!isIsoDate(d)) throw new FinanceError(`Fecha inválida: ${label}.`);
}
function clean(s: string | null | undefined, max = 2000): string | null {
  const v = String(s ?? "").trim();
  return v ? v.slice(0, max) : null;
}
const n = (b: bigint | number | null | undefined) => (b === null || b === undefined ? 0 : Number(b));

async function auditTx(tx: Tx, actor: Actor, action: string, target: { type: string; id: string } | null, details?: Record<string, unknown>) {
  await tx.auditLog.create({
    data: {
      actorType: actor.type,
      actorId: actor.id ?? null,
      actorName: actor.name ?? null,
      action,
      targetType: target?.type ?? null,
      targetId: target?.id ?? null,
      details: details ? JSON.stringify(details, (_k, v) => (typeof v === "bigint" ? Number(v) : v)) : null,
    },
  });
}

/** Serialises concurrent writers on the same logical key for the rest of the transaction. */
async function lockKey(tx: Tx, key: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}

function isUniqueViolation(e: unknown) {
  return typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "P2002";
}

/**
 * Idempotency: the first statement of every multi-record operation inserts its key. A repeated
 * submission (double click, retry, back button) hits the unique index and changes nothing.
 */
async function claimOperation(tx: Tx, kind: string, key: string, actor: Actor, summary?: string) {
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(key)) throw new FinanceError("Falta el identificador de la operación. Recargá la página e intentá de nuevo.");
  const existing = await tx.finOperation.findUnique({ where: { idempotencyKey: key } });
  if (existing) throw new AlreadyDone(existing.id);
  return tx.finOperation.create({ data: { kind, idempotencyKey: key, summary: summary ?? null, createdById: actor.id ?? null } });
}

export class AlreadyDone extends Error {
  constructor(public operationId: string) {
    super("Esta operación ya se registró.");
  }
}

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export interface ConceptInput {
  key?: string;
  name: string;
  description?: string | null;
  category: string;
  unit: string;
  attachTo: string;
  billingFrequency: string;
  billingTrigger: string;
  quantitySource: string;
  defaultQuantityMilli: number | null;
  barrelType?: string | null;
  productionType?: string | null;
  customerVisible: boolean;
  internalNotes?: string | null;
  active: boolean;
  sortOrder?: number;
}

export const CONCEPT_CATEGORIES = ["barrel", "maintenance", "wine", "bottling", "optional", "service", "other"] as const;
export const CONCEPT_UNITS = ["barrel", "liter", "month", "bottle", "unit"] as const;
export const ATTACH_TO = ["barrel", "production", "none"] as const;
export const FREQUENCIES = ["once", "monthly", "per_production", "on_demand"] as const;
export const TRIGGERS = ["ownership_start", "production_start", "bottling", "periodic", "manual"] as const;
export const QUANTITY_SOURCES = ["fixed", "production_liters", "bottling_bottles"] as const;

function validateConcept(c: ConceptInput) {
  const name = clean(c.name, 120);
  if (!name) throw new FinanceError("El concepto necesita un nombre.");
  const inList = (v: string, list: readonly string[], label: string) => {
    if (!list.includes(v)) throw new FinanceError(`Valor inválido: ${label}.`);
  };
  inList(c.category, CONCEPT_CATEGORIES, "categoría");
  inList(c.unit, CONCEPT_UNITS, "unidad");
  inList(c.attachTo, ATTACH_TO, "se asocia a");
  inList(c.billingFrequency, FREQUENCIES, "frecuencia");
  inList(c.billingTrigger, TRIGGERS, "momento de cobro");
  inList(c.quantitySource, QUANTITY_SOURCES, "origen de la cantidad");
  if (c.defaultQuantityMilli !== null && (!Number.isInteger(c.defaultQuantityMilli) || c.defaultQuantityMilli < 0)) throw new FinanceError("Cantidad por defecto inválida.");
  return name;
}

function slug(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "concepto";
}

export async function saveConcept(id: string | null, c: ConceptInput, actor: Actor) {
  const name = validateConcept(c);
  const data = {
    name,
    description: clean(c.description),
    category: c.category,
    unit: c.unit,
    attachTo: c.attachTo,
    billingFrequency: c.billingFrequency,
    billingTrigger: c.billingTrigger,
    quantitySource: c.quantitySource,
    defaultQuantity: c.defaultQuantityMilli === null ? null : milliToDecimal(c.defaultQuantityMilli),
    barrelType: clean(c.barrelType, 120),
    productionType: clean(c.productionType, 120),
    customerVisible: c.customerVisible,
    internalNotes: clean(c.internalNotes),
    active: c.active,
    sortOrder: c.sortOrder ?? 0,
  };
  return prisma.$transaction(async (tx) => {
    if (id) {
      const before = await tx.finConcept.findUnique({ where: { id } });
      if (!before) throw new FinanceError("Concepto inexistente.");
      const after = await tx.finConcept.update({ where: { id }, data });
      await auditTx(tx, actor, "finance.concept_updated", { type: "FinConcept", id }, { before: { ...before, defaultQuantity: before.defaultQuantity?.toString() ?? null }, after: data });
      return after;
    }
    let key = slug(c.key || name);
    if (await tx.finConcept.findUnique({ where: { key } })) key = `${key}_${Date.now().toString(36)}`;
    const created = await tx.finConcept.create({ data: { ...data, key } });
    await auditTx(tx, actor, "finance.concept_created", { type: "FinConcept", id: created.id }, { key, ...data });
    return created;
  });
}

type PriceInput = { currency: string; unitPriceMinor: number; effectiveFrom: IsoDate; note?: string | null };

function checkPrice(p: PriceInput) {
  assertCurrency(p.currency);
  assertDate(p.effectiveFrom, "vigencia");
  if (!Number.isInteger(p.unitPriceMinor) || p.unitPriceMinor < 0) throw new FinanceError("Precio inválido.");
}

async function addPriceVersionTx(tx: Tx, conceptId: string, p: PriceInput, actor: Actor) {
  await lockKey(tx, `price:${conceptId}`);
  const concept = await tx.finConcept.findUnique({ where: { id: conceptId } });
  if (!concept) throw new FinanceError("Concepto inexistente.");
  const last = await tx.finPrice.findFirst({ where: { conceptId }, orderBy: { version: "desc" } });
  const version = (last?.version ?? 0) + 1;
  const created = await tx.finPrice.create({
    data: { conceptId, version, currency: p.currency, unitPriceMinor: BigInt(p.unitPriceMinor), effectiveFrom: isoToDate(p.effectiveFrom), note: clean(p.note, 500), createdById: actor.id ?? null },
  });
  await auditTx(tx, actor, "finance.price_version_added", { type: "FinConcept", id: conceptId }, {
    version,
    currency: p.currency,
    unitPriceMinor: p.unitPriceMinor,
    effectiveFrom: p.effectiveFrom,
    previous: last ? { version: last.version, currency: last.currency, unitPriceMinor: n(last.unitPriceMinor), effectiveFrom: dateToIso(last.effectiveFrom) } : null,
  });
  return created;
}

/** New price version. Existing charges keep their own snapshot: nothing else changes. */
export async function addPriceVersion(conceptId: string, p: PriceInput, actor: Actor) {
  checkPrice(p);
  return prisma.$transaction((tx) => addPriceVersionTx(tx, conceptId, p, actor));
}

/** Several general prices at once (the «Precios generales» table): one transaction, one version per changed concept. */
export async function setCatalogPrices(items: { conceptId: string; currency: string; unitPriceMinor: number }[], effectiveFrom: IsoDate, note: string | null, actor: Actor) {
  if (!items.length) throw new FinanceError("No hay precios para guardar.");
  if (new Set(items.map((i) => i.conceptId)).size !== items.length) throw new FinanceError("Concepto repetido.");
  for (const i of items) checkPrice({ ...i, effectiveFrom });
  return prisma.$transaction(async (tx) => {
    for (const i of items) await addPriceVersionTx(tx, i.conceptId, { ...i, effectiveFrom, note }, actor);
    return items.length;
  });
}

function checkBp(bp: number) {
  if (!Number.isInteger(bp) || bp <= 0 || bp > 10000) throw new FinanceError("El descuento debe ser mayor a 0 % y hasta 100 %.");
}

/** Special price for an owner / barrel / production: a fixed price or a percent discount. Replaces (ends) the previous active one for the same target. */
export async function setAgreement(
  a: { conceptId: string; scope: "owner" | "barrel" | "production"; targetId: string; currency?: string | null; unitPriceMinor?: number | null; discountBp?: number | null; note?: string | null },
  actor: Actor
) {
  if (!["owner", "barrel", "production"].includes(a.scope)) throw new FinanceError("Nivel de precio inválido.");
  const isDiscount = a.discountBp != null;
  if (isDiscount) checkBp(a.discountBp!);
  else {
    assertCurrency(a.currency ?? "");
    if (!Number.isInteger(a.unitPriceMinor) || a.unitPriceMinor! < 0) throw new FinanceError("Precio inválido.");
  }
  return prisma.$transaction(async (tx) => {
    const target =
      a.scope === "owner" ? await tx.owner.findUnique({ where: { id: a.targetId } }) :
      a.scope === "barrel" ? await tx.barrel.findUnique({ where: { id: a.targetId } }) :
      await tx.wineProject.findUnique({ where: { id: a.targetId } });
    if (!target) throw new FinanceError("No se encontró el destino del precio especial.");
    const where = { conceptId: a.conceptId, scope: a.scope, endedAt: null, ownerId: a.scope === "owner" ? a.targetId : null, barrelId: a.scope === "barrel" ? a.targetId : null, productionId: a.scope === "production" ? a.targetId : null };
    const previous = await tx.finPriceAgreement.findMany({ where });
    if (previous.length) await tx.finPriceAgreement.updateMany({ where, data: { endedAt: new Date(), endedById: actor.id ?? null } });
    const created = await tx.finPriceAgreement.create({
      data: {
        conceptId: a.conceptId, scope: a.scope, ownerId: where.ownerId, barrelId: where.barrelId, productionId: where.productionId,
        currency: isDiscount ? null : a.currency!, unitPriceMinor: isDiscount ? null : BigInt(a.unitPriceMinor!), discountBp: isDiscount ? a.discountBp! : null,
        note: clean(a.note, 500), createdById: actor.id ?? null,
      },
    });
    await auditTx(tx, actor, "finance.agreement_set", { type: "FinConcept", id: a.conceptId }, { scope: a.scope, targetId: a.targetId, currency: a.currency ?? null, unitPriceMinor: a.unitPriceMinor ?? null, discountBp: a.discountBp ?? null, replaced: previous.map(ruleSummary) });
    return created;
  });
}

type AgreementRow = { id: string; conceptId: string | null; currency: string | null; unitPriceMinor: bigint | null; discountBp: number | null };
const ruleSummary = (p: AgreementRow) => ({ id: p.id, conceptId: p.conceptId, currency: p.currency, unitPriceMinor: p.unitPriceMinor === null ? null : n(p.unitPriceMinor), discountBp: p.discountBp });

export type OwnerPricingItem = { conceptId: string; kind: "price"; currency: string; unitPriceMinor: number } | { conceptId: string; kind: "discount"; discountBp: number };

/**
 * All the special prices of one customer, saved at once (the «Precios especiales» screen): a general
 * discount (or none) and, per concept, a fixed price or a percent discount. Concepts left out go back
 * to the general price. Unchanged rules are kept as they are; changed ones are ended and recreated.
 */
export async function setOwnerPricing(ownerId: string, p: { generalBp: number | null; items: OwnerPricingItem[]; note?: string | null }, actor: Actor) {
  if (p.generalBp !== null) checkBp(p.generalBp);
  if (new Set(p.items.map((i) => i.conceptId)).size !== p.items.length) throw new FinanceError("Concepto repetido.");
  for (const i of p.items) {
    if (i.kind === "discount") checkBp(i.discountBp);
    else {
      assertCurrency(i.currency);
      if (!Number.isInteger(i.unitPriceMinor) || i.unitPriceMinor < 0) throw new FinanceError("Precio inválido.");
    }
  }
  return prisma.$transaction(async (tx) => {
    await lockKey(tx, `owner-pricing:${ownerId}`);
    if (!(await tx.owner.findUnique({ where: { id: ownerId } }))) throw new FinanceError("Cliente inexistente.");
    if (p.items.length) {
      const found = await tx.finConcept.count({ where: { id: { in: p.items.map((i) => i.conceptId) } } });
      if (found !== p.items.length) throw new FinanceError("Concepto inexistente.");
    }
    const current = await tx.finPriceAgreement.findMany({ where: { scope: "owner", ownerId, endedAt: null } });
    const wanted = new Map<string, { currency: string | null; unitPriceMinor: number | null; discountBp: number | null }>();
    if (p.generalBp !== null) wanted.set("", { currency: null, unitPriceMinor: null, discountBp: p.generalBp });
    for (const i of p.items) wanted.set(i.conceptId, i.kind === "discount" ? { currency: null, unitPriceMinor: null, discountBp: i.discountBp } : { currency: i.currency, unitPriceMinor: i.unitPriceMinor, discountBp: null });

    const ended: AgreementRow[] = [];
    const created: { conceptId: string | null; currency: string | null; unitPriceMinor: number | null; discountBp: number | null }[] = [];
    const keep = new Set<string>();
    for (const r of current) {
      const w = wanted.get(r.conceptId ?? "");
      const same = w && w.currency === r.currency && w.discountBp === r.discountBp && (w.unitPriceMinor === null ? r.unitPriceMinor === null : r.unitPriceMinor !== null && n(r.unitPriceMinor) === w.unitPriceMinor);
      if (same) keep.add(r.conceptId ?? "");
      else ended.push(r);
    }
    if (ended.length) await tx.finPriceAgreement.updateMany({ where: { id: { in: ended.map((r) => r.id) } }, data: { endedAt: new Date(), endedById: actor.id ?? null } });
    for (const [key, w] of wanted) {
      if (keep.has(key)) continue;
      await tx.finPriceAgreement.create({
        data: { conceptId: key || null, scope: "owner", ownerId, currency: w.currency, unitPriceMinor: w.unitPriceMinor === null ? null : BigInt(w.unitPriceMinor), discountBp: w.discountBp, note: clean(p.note, 500), createdById: actor.id ?? null },
      });
      created.push({ conceptId: key || null, ...w });
    }
    if (ended.length || created.length) {
      await auditTx(tx, actor, "finance.owner_pricing_set", { type: "Owner", id: ownerId }, { ended: ended.map(ruleSummary), created });
    }
    return { ended: ended.length, created: created.length };
  });
}

export async function endAgreement(id: string, actor: Actor) {
  return prisma.$transaction(async (tx) => {
    const a = await tx.finPriceAgreement.findUnique({ where: { id } });
    if (!a || a.endedAt) throw new FinanceError("El precio especial ya no está vigente.");
    await tx.finPriceAgreement.update({ where: { id }, data: { endedAt: new Date(), endedById: actor.id ?? null } });
    await auditTx(tx, actor, "finance.agreement_ended", a.conceptId ? { type: "FinConcept", id: a.conceptId } : { type: "Owner", id: a.ownerId! }, { agreementId: id });
  });
}

/** DB row → pricing rule (see rules.ts `Agreement`). */
export function toAgreement(a: { id: string; conceptId: string | null; scope: string; ownerId: string | null; barrelId: string | null; productionId: string | null; currency: string | null; unitPriceMinor: bigint | null; discountBp: number | null }): Agreement {
  return {
    id: a.id,
    scope: a.scope as Agreement["scope"],
    ownerId: a.ownerId,
    barrelId: a.barrelId,
    productionId: a.productionId,
    currency: a.currency,
    unitPriceMinor: a.unitPriceMinor === null ? null : n(a.unitPriceMinor),
    discountBp: a.discountBp,
    allConcepts: a.conceptId === null,
  };
}

/** Suggested price for a concept in a context (used by every form and re-checked on save). */
export async function suggestPrice(conceptId: string, ctx: { ownerId?: string | null; barrelId?: string | null; productionId?: string | null; date: IsoDate }, db: Tx | typeof prisma = prisma) {
  const [prices, agreements] = await Promise.all([
    db.finPrice.findMany({ where: { conceptId } }),
    db.finPriceAgreement.findMany({ where: { endedAt: null, OR: [{ conceptId }, { conceptId: null, ...(ctx.ownerId ? { ownerId: ctx.ownerId } : { id: "-" }) }] } }),
  ]);
  return resolvePrice(
    prices.map((p) => ({ id: p.id, version: p.version, currency: p.currency, unitPriceMinor: n(p.unitPriceMinor), effectiveFrom: dateToIso(p.effectiveFrom)! })),
    agreements.map(toAgreement),
    ctx
  );
}

// ---------------------------------------------------------------------------
// Responsibilities (default split of a barrel's charges among its owners)
// ---------------------------------------------------------------------------

export async function setResponsibilities(barrelId: string, rows: { ownerId: string; percent: number }[], actor: Actor) {
  const total = rows.reduce((a, r) => a + r.percent, 0);
  if (rows.some((r) => !Number.isInteger(r.percent) || r.percent <= 0)) throw new FinanceError("Porcentajes inválidos.");
  if (rows.length && total !== 10000) throw new FinanceError("Los porcentajes deben sumar 100 %.");
  return prisma.$transaction(async (tx) => {
    const active = await tx.barrelOwnership.findMany({ where: { barrelId, endedAt: null }, select: { ownerId: true } });
    const activeIds = new Set(active.map((a) => a.ownerId));
    if (rows.some((r) => !activeIds.has(r.ownerId))) throw new FinanceError("Solo se puede asignar responsabilidad a clientes activos de la barrica.");
    const before = await tx.finResponsibility.findMany({ where: { barrelId } });
    await tx.finResponsibility.deleteMany({ where: { barrelId } });
    for (const r of rows) await tx.finResponsibility.create({ data: { barrelId, ownerId: r.ownerId, percent: (r.percent / 100).toFixed(2) } });
    await auditTx(tx, actor, "finance.responsibility_set", { type: "Barrel", id: barrelId }, { before: before.map((b) => ({ ownerId: b.ownerId, percent: b.percent.toString() })), after: rows.map((r) => ({ ownerId: r.ownerId, percent: (r.percent / 100).toFixed(2) })) });
  });
}

// ---------------------------------------------------------------------------
// Charges
// ---------------------------------------------------------------------------

export interface ChargeInput {
  kind?: "charge" | "opening_balance";
  conceptId: string | null;
  /** Shown label. Defaults to the concept name. */
  label?: string | null;
  description?: string | null;
  barrelId: string | null;
  productionId: string | null;
  periodLabel?: string | null;
  periodStart?: IsoDate | null;
  periodEnd?: IsoDate | null;
  qtyMilli: number;
  unitPriceMinor: number;
  currency: string;
  discountMinor: number;
  issueDate: IsoDate;
  shares: ShareInput[];
  installments: InstallmentPlan;
  /** Future estimate: obligations are "scheduled" and not owed until confirmed. */
  estimated: boolean;
  adminNotes?: string | null;
  customerNotes?: string | null;
  templateId?: string | null;
}

export interface CreatedCharge {
  id: string;
  label: string;
  totalMinor: number;
  currency: string;
}

/**
 * Creates one or more charges (a quick charge, a template application, a batch, an opening balance)
 * atomically, behind one idempotency key. Any duplicate, inconsistency or rule violation aborts all.
 */
export async function createCharges(op: { kind: "charge" | "template" | "batch" | "opening"; key: string; summary?: string }, lines: ChargeInput[], actor: Actor): Promise<CreatedCharge[]> {
  if (lines.length === 0) throw new FinanceError("No hay conceptos para generar.");
  if (lines.length > 500) throw new FinanceError("Demasiados conceptos en una sola operación.");
  try {
    return await prisma.$transaction(
      async (tx) => {
        const operation = await claimOperation(tx, op.kind, op.key, actor, op.summary);
        const out: CreatedCharge[] = [];
        for (const [i, line] of lines.entries()) {
          try {
            out.push(await createChargeTx(tx, line, operation.id, actor));
          } catch (e) {
            if (e instanceof FinanceError || e instanceof FinanceRuleError) throw new FinanceError(lines.length > 1 ? `Línea ${i + 1}: ${e.message}` : e.message);
            throw e;
          }
        }
        return out;
      },
      { timeout: 60000, maxWait: 10000 }
    );
  } catch (e) {
    if (isUniqueViolation(e)) throw new FinanceError("Ese cargo ya existe (se intentó generar dos veces). No se registró nada.");
    throw e;
  }
}

async function createChargeTx(tx: Tx, c: ChargeInput, operationId: string, actor: Actor): Promise<CreatedCharge> {
  const kind = c.kind ?? "charge";
  assertCurrency(c.currency);
  assertDate(c.issueDate, "emisión");
  if (c.periodStart) assertDate(c.periodStart, "inicio del período");
  if (c.periodEnd) assertDate(c.periodEnd, "fin del período");
  if (c.installments.firstDueDate) assertDate(c.installments.firstDueDate, "vencimiento");
  if (!Number.isInteger(c.qtyMilli) || c.qtyMilli < 0) throw new FinanceError("Cantidad inválida.");
  if (!Number.isInteger(c.unitPriceMinor) || c.unitPriceMinor < 0) throw new FinanceError("Precio inválido.");

  const concept = c.conceptId ? await tx.finConcept.findUnique({ where: { id: c.conceptId } }) : null;
  if (c.conceptId && !concept) throw new FinanceError("Concepto inexistente.");
  if (concept && !concept.active) throw new FinanceError(`El concepto «${concept.name}» está inactivo.`);
  const label = clean(c.label, 160) ?? concept?.name ?? null;
  if (!label) throw new FinanceError("El cargo necesita un concepto o una descripción.");

  // Context consistency: production belongs to the barrel; owners are (or were) owners of the barrel.
  let barrelId = c.barrelId || null;
  const productionId = c.productionId || null;
  if (productionId) {
    const p = await tx.wineProject.findUnique({ where: { id: productionId }, select: { id: true, barrelId: true, barrels: { select: { id: true } } } });
    if (!p) throw new FinanceError("Producción inexistente.");
    const barrelsOfP = new Set([p.barrelId, ...p.barrels.map((b) => b.id)].filter(Boolean) as string[]);
    if (barrelId && !barrelsOfP.has(barrelId)) throw new FinanceError("Ese vino no pertenece a la barrica elegida.");
    if (!barrelId) barrelId = p.barrelId ?? p.barrels[0]?.id ?? null;
  }
  if (barrelId) {
    const b = await tx.barrel.findUnique({ where: { id: barrelId }, select: { id: true } });
    if (!b) throw new FinanceError("Barrica inexistente.");
    const ownerships = await tx.barrelOwnership.findMany({ where: { barrelId }, select: { ownerId: true } });
    const known = new Set(ownerships.map((o) => o.ownerId));
    const strangers = c.shares.filter((s) => !known.has(s.ownerId));
    if (strangers.length) throw new FinanceError("Un responsable del cargo no es ni fue cliente de esa barrica.");
  }
  const owners = await tx.owner.findMany({ where: { id: { in: c.shares.map((s) => s.ownerId) } }, select: { id: true } });
  if (owners.length !== new Set(c.shares.map((s) => s.ownerId)).size) throw new FinanceError("Responsable inexistente.");

  // Price snapshot. The suggested price is recomputed here: if the submitted unit price differs, the
  // charge is recorded as a manual override (the catalog itself is never touched).
  let priceSource: string = kind === "opening_balance" ? "opening" : "manual";
  let priceId: string | null = null;
  let priceVersion: number | null = null;
  let agreementId: string | null = null;
  let catalogUnitPriceMinor: number | null = null;
  if (concept && kind === "charge") {
    const suggested = await suggestPrice(concept.id, { ownerId: c.shares.length === 1 ? c.shares[0].ownerId : null, barrelId, productionId, date: c.issueDate }, tx);
    catalogUnitPriceMinor = suggested?.catalog?.unitPriceMinor ?? null;
    if (suggested && suggested.unitPriceMinor === c.unitPriceMinor && suggested.currency === c.currency) {
      priceSource = suggested.source;
      priceId = suggested.priceId ?? suggested.catalog?.id ?? null;
      priceVersion = suggested.priceVersion ?? suggested.catalog?.version ?? null;
      agreementId = suggested.agreementId;
    } else {
      priceId = suggested?.catalog?.id ?? null;
      priceVersion = suggested?.catalog?.version ?? null;
    }
  }

  const line = chargeLine(c.qtyMilli, c.unitPriceMinor, c.discountMinor);

  // Duplicate protection (opening balances and custom concepts have none).
  const plan = kind === "charge"
    ? dedupePlan({ conceptKey: concept?.key ?? null, frequency: concept?.billingFrequency ?? null, barrelId, productionId, periodStart: c.periodStart ?? null, periodEnd: c.periodEnd ?? null })
    : { key: null, lockKey: null, checkPeriodOverlap: false };
  if (plan.error) throw new FinanceError(plan.error);
  if (plan.lockKey) await lockKey(tx, plan.lockKey);
  if (plan.key) {
    const dup = await tx.finCharge.findFirst({ where: { dedupeKey: plan.key, status: "active" }, select: { id: true } });
    if (dup) throw new FinanceError(`«${label}» ya fue generado para ${productionId ? "este vino" : "esta barrica"}${c.periodStart ? " en ese período" : ""}. Para volver a cobrarlo, anulá primero el cargo existente.`);
  }
  if (plan.checkPeriodOverlap && concept && barrelId) {
    const others = await tx.finCharge.findMany({ where: { conceptId: concept.id, barrelId, status: "active", periodStart: { not: null }, periodEnd: { not: null } }, select: { periodStart: true, periodEnd: true, periodLabel: true } });
    const mine = { start: c.periodStart!, end: c.periodEnd! };
    const clash = others.find((o) => periodsOverlap(mine, { start: dateToIso(o.periodStart)!, end: dateToIso(o.periodEnd)! }));
    if (clash) throw new FinanceError(`«${label}» ya está cobrado para un período que se superpone (${clash.periodLabel ?? `${dateToIso(clash.periodStart)} a ${dateToIso(clash.periodEnd)}`}).`);
  }

  const parts = planObligations({ originalMinor: line.originalMinor, discountMinor: line.discountMinor }, c.shares, c.installments);

  const charge = await tx.finCharge.create({
    data: {
      kind,
      conceptId: concept?.id ?? null,
      conceptKey: concept?.key ?? null,
      label,
      description: clean(c.description, 500),
      barrelId,
      productionId,
      periodLabel: clean(c.periodLabel, 80),
      periodStart: c.periodStart ? isoToDate(c.periodStart) : null,
      periodEnd: c.periodEnd ? isoToDate(c.periodEnd) : null,
      quantity: milliToDecimal(c.qtyMilli),
      unitPriceMinor: BigInt(c.unitPriceMinor),
      originalMinor: BigInt(line.originalMinor),
      discountMinor: BigInt(line.discountMinor),
      totalMinor: BigInt(line.totalMinor),
      currency: c.currency,
      priceSource,
      priceId,
      priceVersion,
      agreementId,
      catalogUnitPriceMinor: catalogUnitPriceMinor === null ? null : BigInt(catalogUnitPriceMinor),
      issueDate: isoToDate(c.issueDate),
      dedupeKey: plan.key,
      operationId,
      templateId: c.templateId ?? null,
      adminNotes: clean(c.adminNotes),
      customerNotes: clean(c.customerNotes),
      createdById: actor.id ?? null,
    },
  });
  for (const p of parts) {
    await tx.finObligation.create({
      data: {
        chargeId: charge.id,
        ownerId: p.ownerId,
        status: c.estimated ? "scheduled" : "confirmed",
        currency: c.currency,
        originalMinor: BigInt(p.originalMinor),
        discountMinor: BigInt(p.discountMinor),
        amountMinor: BigInt(p.amountMinor),
        sharePercent: p.sharePercent === null ? null : (p.sharePercent / 100).toFixed(2),
        installmentNo: p.installmentNo,
        installmentCount: p.installmentCount,
        dueDate: p.dueDate ? isoToDate(p.dueDate) : null,
        confirmedAt: c.estimated ? null : new Date(),
      },
    });
  }
  for (const ownerId of new Set(parts.map((p) => p.ownerId))) {
    await auditTx(tx, actor, kind === "opening_balance" ? "finance.opening_balance_created" : "finance.charge_created", { type: "Owner", id: ownerId }, {
      chargeId: charge.id,
      label,
      barrelId,
      productionId,
      currency: c.currency,
      quantity: milliToDecimal(c.qtyMilli),
      unitPriceMinor: c.unitPriceMinor,
      originalMinor: line.originalMinor,
      discountMinor: line.discountMinor,
      totalMinor: line.totalMinor,
      priceSource,
      priceVersion,
      estimated: c.estimated,
      share: parts.filter((p) => p.ownerId === ownerId).reduce((a, p) => a + p.amountMinor, 0),
    });
  }
  return { id: charge.id, label, totalMinor: line.totalMinor, currency: c.currency };
}

/** Cancels a whole charge (all its obligations). Not allowed while payments are applied to it. */
export async function cancelCharge(chargeId: string, reason: string, actor: Actor) {
  const why = clean(reason, 500);
  if (!why) throw new FinanceError("Indicá el motivo de la anulación.");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "FinCharge" WHERE "id" = ${chargeId} FOR UPDATE`;
    const charge = await tx.finCharge.findUnique({ where: { id: chargeId }, include: { obligations: { select: { id: true, ownerId: true } } } });
    if (!charge) throw new FinanceError("Cargo inexistente.");
    if (charge.status === "cancelled") throw new FinanceError("El cargo ya estaba anulado.");
    // Audit 2026-12 (FIN-02): payments lock the OBLIGATION rows (openObligationsTx), not the charge.
    // Lock them too, so a payment being applied right now either finishes first (and the cancel is
    // refused below) or waits and then sees the obligation as cancelled.
    const obligationIds = charge.obligations.map((o) => o.id);
    if (obligationIds.length) await tx.$queryRaw`SELECT "id" FROM "FinObligation" WHERE "id" = ANY(${obligationIds}::text[]) FOR UPDATE`;
    const applied = await tx.finAllocation.count({ where: { obligationId: { in: charge.obligations.map((o) => o.id) }, reversedAt: null } });
    if (applied) throw new FinanceError("Hay pagos imputados a este cargo. Primero desimputá o revertí esos pagos (el dinero queda como saldo a favor).");
    const now = new Date();
    await tx.finCharge.update({ where: { id: chargeId }, data: { status: "cancelled", cancelledAt: now, cancelledById: actor.id ?? null, cancelReason: why } });
    await tx.finObligation.updateMany({ where: { chargeId, status: { not: "cancelled" } }, data: { status: "cancelled", cancelledAt: now, cancelledById: actor.id ?? null, cancelReason: why } });
    for (const ownerId of new Set(charge.obligations.map((o) => o.ownerId))) {
      await auditTx(tx, actor, "finance.charge_cancelled", { type: "Owner", id: ownerId }, { chargeId, label: charge.label, totalMinor: n(charge.totalMinor), currency: charge.currency, reason: why });
    }
  });
}

/** Turns an estimated (scheduled) obligation into a confirmed one: from now on it is owed. */
export async function confirmScheduled(obligationIds: string[], actor: Actor, dueDate?: IsoDate | null) {
  if (dueDate) assertDate(dueDate, "vencimiento");
  return prisma.$transaction(async (tx) => {
    const rows = await tx.finObligation.findMany({ where: { id: { in: obligationIds }, status: "scheduled" }, include: { charge: { select: { label: true } } } });
    if (rows.length !== obligationIds.length) throw new FinanceError("Algún concepto ya no está programado.");
    for (const o of rows) {
      await tx.finObligation.update({ where: { id: o.id }, data: { status: "confirmed", confirmedAt: new Date(), ...(dueDate ? { dueDate: isoToDate(dueDate) } : {}) } });
      await auditTx(tx, actor, "finance.obligation_confirmed", { type: "Owner", id: o.ownerId }, { obligationId: o.id, label: o.charge.label, dueDate: dueDate ?? dateToIso(o.dueDate) });
    }
  });
}

/**
 * Recurring installments (monthly maintenance) are created as "estimated" with a due date each.
 * When that date arrives they are certain, so they become owed on their own instead of staff
 * confirming every month by hand. Only concepts billed periodically: bottling and other estimates
 * keep waiting for staff, because their amount depends on what actually happens.
 * Idempotent and cheap (one indexed query when there is nothing to do); audited as the system.
 */
export async function confirmDuePeriodicObligations(today: IsoDate = todayInArgentina()): Promise<number> {
  const due = await prisma.finObligation.findMany({
    where: { status: "scheduled", dueDate: { lte: isoToDate(today) }, charge: { status: "active", concept: { billingTrigger: "periodic" } } },
    select: { id: true },
    take: 500,
  });
  if (!due.length) return 0;
  const system: Actor = { type: "system", name: "Confirmación automática" };
  return prisma.$transaction(async (tx) => {
    let count = 0;
    for (const { id } of due) {
      // Re-checked inside the transaction: two concurrent page loads never confirm twice.
      const moved = await tx.finObligation.updateMany({ where: { id, status: "scheduled" }, data: { status: "confirmed", confirmedAt: new Date() } });
      if (!moved.count) continue;
      const o = await tx.finObligation.findUniqueOrThrow({ where: { id }, include: { charge: { select: { label: true } } } });
      await auditTx(tx, system, "finance.obligation_auto_confirmed", { type: "Owner", id: o.ownerId }, { obligationId: id, label: o.charge.label, installment: `${o.installmentNo}/${o.installmentCount}`, dueDate: dateToIso(o.dueDate) });
      count++;
    }
    return count;
  });
}

export async function setDueDate(obligationId: string, dueDate: IsoDate | null, reason: string, actor: Actor) {
  if (dueDate) assertDate(dueDate, "vencimiento");
  const why = clean(reason, 500);
  if (!why) throw new FinanceError("Indicá el motivo del cambio de vencimiento.");
  return prisma.$transaction(async (tx) => {
    const o = await tx.finObligation.findUnique({ where: { id: obligationId } });
    if (!o || o.status === "cancelled") throw new FinanceError("Concepto inexistente o anulado.");
    await tx.finObligation.update({ where: { id: obligationId }, data: { dueDate: dueDate ? isoToDate(dueDate) : null } });
    await auditTx(tx, actor, "finance.due_date_changed", { type: "Owner", id: o.ownerId }, { obligationId, before: dateToIso(o.dueDate), after: dueDate, reason: why });
  });
}

/** Discount (negative) or surcharge / correction (positive) on top of an obligation. Never below what is already paid. */
export async function addAdjustment(obligationId: string, a: { kind: "discount" | "surcharge" | "correction"; amountMinor: number; reason: string }, actor: Actor) {
  const why = clean(a.reason, 500);
  if (!why) throw new FinanceError("Indicá el motivo del ajuste.");
  if (!["discount", "surcharge", "correction"].includes(a.kind)) throw new FinanceError("Tipo de ajuste inválido.");
  if (!Number.isInteger(a.amountMinor) || a.amountMinor === 0) throw new FinanceError("Importe de ajuste inválido.");
  const signed = a.kind === "discount" ? -Math.abs(a.amountMinor) : a.kind === "surcharge" ? Math.abs(a.amountMinor) : a.amountMinor;
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "FinObligation" WHERE "id" = ${obligationId} FOR UPDATE`;
    const o = await tx.finObligation.findUnique({ where: { id: obligationId }, include: { adjustments: true, charge: { select: { label: true } } } });
    if (!o || o.status === "cancelled") throw new FinanceError("Concepto inexistente o anulado.");
    const paid = await paidOn(tx, obligationId);
    const before = n(o.amountMinor) + o.adjustments.reduce((s, x) => s + n(x.amountMinor), 0);
    const after = before + signed;
    if (after < 0) throw new FinanceError("El ajuste deja el importe en negativo.");
    if (after < paid) throw new FinanceError("El ajuste deja el importe por debajo de lo ya pagado. Desimputá primero el excedente (queda como saldo a favor).");
    await tx.finAdjustment.create({ data: { obligationId, kind: a.kind, amountMinor: BigInt(signed), reason: why, createdById: actor.id ?? null } });
    await auditTx(tx, actor, "finance.adjustment_added", { type: "Owner", id: o.ownerId }, { obligationId, label: o.charge.label, kind: a.kind, amountMinor: signed, before, after, currency: o.currency, reason: why });
  });
}

async function paidOn(tx: Tx, obligationId: string) {
  const r = await tx.finAllocation.aggregate({ where: { obligationId, reversedAt: null, payment: { status: "confirmed" } }, _sum: { amountMinor: true } });
  return n(r._sum.amountMinor);
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

/** The owner's open obligations, with figures computed inside the transaction (rows locked). */
async function openObligationsTx(tx: Tx, ownerId: string, ids: string[]): Promise<Map<string, OpenObligation>> {
  if (ids.length) await tx.$queryRaw`SELECT "id" FROM "FinObligation" WHERE "id" = ANY(${ids}::text[]) FOR UPDATE`;
  const rows = await tx.finObligation.findMany({
    where: { id: { in: ids }, ownerId },
    include: { adjustments: { select: { amountMinor: true } }, allocations: { where: { reversedAt: null, payment: { status: "confirmed" } }, select: { amountMinor: true } } },
  });
  const today = todayInArgentina();
  return new Map(
    rows.map((o) => {
      const f = obligationFigures({ status: o.status, amountMinor: n(o.amountMinor), adjustmentsMinor: o.adjustments.reduce((s, a) => s + n(a.amountMinor), 0), allocatedMinor: o.allocations.reduce((s, a) => s + n(a.amountMinor), 0), dueDate: dateToIso(o.dueDate) }, today);
      return [o.id, { id: o.id, currency: o.currency, outstanding: f.outstanding, dueDate: dateToIso(o.dueDate), createdAt: o.createdAt.toISOString(), state: f.state }];
    })
  );
}

async function applyAllocationsTx(tx: Tx, payment: { id: string; ownerId: string; currency: string; amountMinor: bigint }, rows: AllocationInput[], actor: Actor) {
  const wanted = rows.filter((r) => r.paymentAmountMinor > 0);
  if (!wanted.length) return [];
  for (const r of wanted) {
    if (r.fx) {
      assertDate(r.fx.date, "fecha del tipo de cambio");
    }
  }
  // Audit 2026-12 (FIN-01): an allocation consumes the owner's credit in this currency, exactly like a
  // refund does. Same lock as registerRefund, so the two can never both spend the same credit.
  await lockKey(tx, `credit:${payment.ownerId}:${payment.currency}`);
  const used = await tx.finAllocation.aggregate({ where: { paymentId: payment.id, reversedAt: null }, _sum: { paymentAmountMinor: true } });
  // Refunds are paid out of the owner's pooled credit, not out of a specific payment, so the payment's
  // own unallocated amount can overstate what is really left. Never allocate more than the pooled
  // credit either (FIN-01: refund, then allocate the same money again → negative credit).
  const available = Math.min(n(payment.amountMinor) - n(used._sum.paymentAmountMinor), await creditOf(tx, payment.ownerId, payment.currency));
  const open = await openObligationsTx(tx, payment.ownerId, wanted.map((r) => r.obligationId));
  const already = await tx.finAllocation.findMany({ where: { paymentId: payment.id, reversedAt: null, obligationId: { in: wanted.map((r) => r.obligationId) } }, select: { obligationId: true } });
  if (already.length) throw new FinanceError("Este pago ya está imputado a uno de esos conceptos. Desimputá primero para corregir.");
  const valid = validateAllocations({ currency: payment.currency, availableMinor: available }, wanted, open);
  for (const v of valid) {
    await tx.finAllocation.create({
      data: {
        paymentId: payment.id,
        obligationId: v.obligationId,
        amountMinor: BigInt(v.amountMinor),
        paymentAmountMinor: BigInt(v.paymentAmountMinor),
        fxRate: v.fx?.rate ?? null,
        fxDate: v.fx ? isoToDate(v.fx.date) : null,
        fxSource: v.fx?.source ?? null,
        createdById: actor.id ?? null,
      },
    });
  }
  return valid;
}

export interface PaymentInput {
  ownerId: string;
  date: IsoDate;
  amountMinor: number;
  currency: string;
  methodId: string | null;
  reference?: string | null;
  notes?: string | null;
  allocations: AllocationInput[];
  idempotencyKey: string;
  /** Historical payment registered during the initial setup. */
  opening?: boolean;
  /** Confirmed now (requires payment.confirm); otherwise it waits for confirmation. */
  confirm: boolean;
}

export async function registerPayment(p: PaymentInput, actor: Actor) {
  assertCurrency(p.currency);
  assertDate(p.date, "fecha del pago");
  if (!Number.isInteger(p.amountMinor) || p.amountMinor <= 0) throw new FinanceError("El importe del pago debe ser mayor a cero.");
  if (p.date > todayInArgentina()) throw new FinanceError("La fecha del pago no puede ser futura.");
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(p.idempotencyKey)) throw new FinanceError("Falta el identificador de la operación. Recargá la página.");
  try {
    return await prisma.$transaction(async (tx) => {
      const owner = await tx.owner.findUnique({ where: { id: p.ownerId }, select: { id: true } });
      if (!owner) throw new FinanceError("Cliente inexistente.");
      const method = p.methodId ? await tx.finPaymentMethod.findUnique({ where: { id: p.methodId } }) : null;
      if (p.methodId && !method) throw new FinanceError("Medio de pago inexistente.");
      const payment = await tx.finPayment.create({
        data: {
          ownerId: p.ownerId,
          kind: "payment",
          status: p.confirm ? "confirmed" : "pending",
          source: p.opening ? "opening" : "admin",
          date: isoToDate(p.date),
          amountMinor: BigInt(p.amountMinor),
          currency: p.currency,
          methodId: method?.id ?? null,
          methodLabel: method?.name ?? null,
          reference: clean(p.reference, 200),
          notes: clean(p.notes),
          idempotencyKey: p.idempotencyKey,
          registeredById: actor.id ?? null,
          registeredByName: actor.name ?? null,
          confirmedById: p.confirm ? (actor.id ?? null) : null,
          confirmedAt: p.confirm ? new Date() : null,
        },
      });
      // A pending payment is not money collected: it is applied only when confirmed.
      const applied = p.confirm ? await applyAllocationsTx(tx, payment, p.allocations, actor) : [];
      await auditTx(tx, actor, p.opening ? "finance.historical_payment_registered" : "finance.payment_registered", { type: "Owner", id: p.ownerId }, {
        paymentId: payment.id,
        status: payment.status,
        date: p.date,
        amountMinor: p.amountMinor,
        currency: p.currency,
        method: method?.name ?? null,
        allocations: applied,
      });
      return payment;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new FinanceError("Este pago ya se registró (envío repetido). No se duplicó.");
    throw e;
  }
}

/** Confirms a pending payment (staff-registered or reported by the customer) and applies it. */
export async function confirmPayment(paymentId: string, allocations: AllocationInput[], actor: Actor, edits?: { amountMinor?: number; date?: IsoDate; methodId?: string | null; reference?: string | null }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "FinPayment" WHERE "id" = ${paymentId} FOR UPDATE`;
    const p = await tx.finPayment.findUnique({ where: { id: paymentId } });
    if (!p) throw new FinanceError("Pago inexistente.");
    if (p.status !== "pending") throw new FinanceError("Este pago no está pendiente de confirmación.");
    const data: Prisma.FinPaymentUpdateInput = { status: "confirmed", confirmedById: actor.id ?? null, confirmedAt: new Date() };
    // The amount actually received may differ from what the customer reported: staff confirm the real one.
    if (edits?.amountMinor !== undefined) {
      if (!Number.isInteger(edits.amountMinor) || edits.amountMinor <= 0) throw new FinanceError("Importe inválido.");
      data.amountMinor = BigInt(edits.amountMinor);
    }
    if (edits?.date) {
      assertDate(edits.date, "fecha del pago");
      data.date = isoToDate(edits.date);
    }
    if (edits?.methodId !== undefined && edits.methodId) {
      const m = await tx.finPaymentMethod.findUnique({ where: { id: edits.methodId } });
      if (!m) throw new FinanceError("Medio de pago inexistente.");
      data.methodId = m.id;
      data.methodLabel = m.name;
    }
    if (edits?.reference !== undefined) data.reference = clean(edits.reference, 200);
    const updated = await tx.finPayment.update({ where: { id: paymentId }, data });
    const applied = await applyAllocationsTx(tx, updated, allocations, actor);
    await auditTx(tx, actor, "finance.payment_confirmed", { type: "Owner", id: p.ownerId }, {
      paymentId,
      reported: { amountMinor: n(p.amountMinor), date: dateToIso(p.date), method: p.methodLabel },
      confirmed: { amountMinor: n(updated.amountMinor), date: dateToIso(updated.date), method: updated.methodLabel },
      currency: p.currency,
      allocations: applied,
    });
  });
}

export async function rejectPayment(paymentId: string, reason: string, actor: Actor) {
  const why = clean(reason, 500);
  if (!why) throw new FinanceError("Indicá el motivo del rechazo.");
  return prisma.$transaction(async (tx) => {
    const p = await tx.finPayment.findUnique({ where: { id: paymentId } });
    if (!p || p.status !== "pending") throw new FinanceError("Este pago no está pendiente de confirmación.");
    await tx.finPayment.update({ where: { id: paymentId }, data: { status: "rejected", rejectedById: actor.id ?? null, rejectedAt: new Date(), rejectReason: why } });
    await auditTx(tx, actor, "finance.payment_rejected", { type: "Owner", id: p.ownerId }, { paymentId, amountMinor: n(p.amountMinor), currency: p.currency, reason: why });
  });
}

/**
 * A payment the customer reported that staff had ALREADY registered by hand: it is closed as
 * «Ya registrado» (status "duplicate") pointing to that payment. Nothing is allocated and the
 * balance does not change (only "confirmed" payments count), and the customer never sees it as
 * rejected — their account shows the payment staff registered.
 */
export async function markPaymentAlreadyRegistered(paymentId: string, matchedPaymentId: string, actor: Actor) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "FinPayment" WHERE "id" = ${paymentId} FOR UPDATE`;
    const p = await tx.finPayment.findUnique({ where: { id: paymentId } });
    if (!p || p.status !== "pending") throw new FinanceError("Este pago no está pendiente de confirmación.");
    if (p.source !== "customer_report") throw new FinanceError("Solo un pago informado por el cliente se puede marcar como ya registrado.");
    const m = await tx.finPayment.findUnique({ where: { id: matchedPaymentId } });
    if (!m || m.id === p.id) throw new FinanceError("Elegí el pago que ya habías registrado.");
    if (m.ownerId !== p.ownerId) throw new FinanceError("El pago elegido es de otro cliente.");
    if (m.status !== "confirmed" || m.kind !== "payment") throw new FinanceError("El pago elegido tiene que ser un pago confirmado.");
    const note = `Ya registrado: corresponde al pago del ${dateToIso(m.date)} (ID ${m.id}).`;
    await tx.finPayment.update({
      where: { id: paymentId },
      data: { status: "duplicate", confirmedById: actor.id ?? null, confirmedAt: new Date(), notes: p.notes ? `${p.notes}\n${note}` : note },
    });
    await auditTx(tx, actor, "finance.payment_already_registered", { type: "Owner", id: p.ownerId }, {
      paymentId,
      matchedPaymentId: m.id,
      reported: { amountMinor: n(p.amountMinor), date: dateToIso(p.date), currency: p.currency },
      matched: { amountMinor: n(m.amountMinor), date: dateToIso(m.date), currency: m.currency },
    });
  });
}

/** Leaves a note on a pending payment asking for more information (shown to staff; the customer is contacted outside the app). */
export async function requestPaymentInfo(paymentId: string, note: string, actor: Actor) {
  const msg = clean(note, 500);
  if (!msg) throw new FinanceError("Escribí qué información falta.");
  return prisma.$transaction(async (tx) => {
    const p = await tx.finPayment.findUnique({ where: { id: paymentId } });
    if (!p || p.status !== "pending") throw new FinanceError("Este pago no está pendiente de confirmación.");
    await tx.finPayment.update({ where: { id: paymentId }, data: { infoRequested: msg } });
    await auditTx(tx, actor, "finance.payment_info_requested", { type: "Owner", id: p.ownerId }, { paymentId, note: msg });
  });
}

/** Applies (part of) the unallocated amount of a confirmed payment — i.e. uses customer credit. */
export async function allocatePayment(paymentId: string, allocations: AllocationInput[], actor: Actor) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "FinPayment" WHERE "id" = ${paymentId} FOR UPDATE`;
    const p = await tx.finPayment.findUnique({ where: { id: paymentId } });
    if (!p || p.status !== "confirmed" || p.kind !== "payment") throw new FinanceError("Solo se imputan pagos confirmados.");
    const applied = await applyAllocationsTx(tx, p, allocations, actor);
    if (!applied.length) throw new FinanceError("No hay nada para imputar.");
    await auditTx(tx, actor, "finance.payment_allocated", { type: "Owner", id: p.ownerId }, { paymentId, currency: p.currency, allocations: applied });
  });
}

/** Undoes one allocation (the money goes back to the payment's unallocated credit). */
export async function reverseAllocation(allocationId: string, reason: string, actor: Actor) {
  const why = clean(reason, 500);
  if (!why) throw new FinanceError("Indicá el motivo.");
  return prisma.$transaction(async (tx) => {
    const a = await tx.finAllocation.findUnique({ where: { id: allocationId }, include: { payment: true, obligation: { include: { charge: { select: { label: true } } } } } });
    if (!a || a.reversedAt) throw new FinanceError("Esa imputación ya no está vigente.");
    await tx.finAllocation.update({ where: { id: allocationId }, data: { reversedAt: new Date(), reversedById: actor.id ?? null } });
    await auditTx(tx, actor, "finance.allocation_reversed", { type: "Owner", id: a.payment.ownerId }, { allocationId, paymentId: a.paymentId, obligationId: a.obligationId, label: a.obligation.charge.label, amountMinor: n(a.amountMinor), currency: a.obligation.currency, reason: why });
  });
}

/** Reverses a confirmed payment (bounced transfer, error…): its allocations are undone, the debt reopens. */
export async function reversePayment(paymentId: string, reason: string, actor: Actor) {
  const why = clean(reason, 500);
  if (!why) throw new FinanceError("Indicá el motivo de la reversión.");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "FinPayment" WHERE "id" = ${paymentId} FOR UPDATE`;
    const p = await tx.finPayment.findUnique({ where: { id: paymentId } });
    if (!p || p.status !== "confirmed") throw new FinanceError("Solo se revierten pagos confirmados.");
    const now = new Date();
    const allocs = await tx.finAllocation.findMany({ where: { paymentId, reversedAt: null } });
    await tx.finAllocation.updateMany({ where: { paymentId, reversedAt: null }, data: { reversedAt: now, reversedById: actor.id ?? null } });
    await tx.finPayment.update({ where: { id: paymentId }, data: { status: "reversed", reversedAt: now, reversedById: actor.id ?? null, reversalReason: why } });
    await auditTx(tx, actor, p.kind === "refund" ? "finance.refund_reversed" : "finance.payment_reversed", { type: "Owner", id: p.ownerId }, { paymentId, amountMinor: n(p.amountMinor), currency: p.currency, reason: why, allocationsUndone: allocs.map((a) => ({ obligationId: a.obligationId, amountMinor: n(a.amountMinor) })) });
  });
}

/** Refund of unallocated customer credit (money returned). Cannot exceed the available credit. */
export async function registerRefund(r: { ownerId: string; date: IsoDate; amountMinor: number; currency: string; methodId: string | null; reference?: string | null; reason: string; idempotencyKey: string }, actor: Actor) {
  assertCurrency(r.currency);
  assertDate(r.date, "fecha");
  const why = clean(r.reason, 500);
  if (!why) throw new FinanceError("Indicá el motivo de la devolución.");
  if (!Number.isInteger(r.amountMinor) || r.amountMinor <= 0) throw new FinanceError("Importe inválido.");
  try {
    return await prisma.$transaction(async (tx) => {
      await lockKey(tx, `credit:${r.ownerId}:${r.currency}`);
      const credit = await creditOf(tx, r.ownerId, r.currency);
      if (r.amountMinor > credit) throw new FinanceError("La devolución supera el saldo a favor disponible en esa moneda.");
      const method = r.methodId ? await tx.finPaymentMethod.findUnique({ where: { id: r.methodId } }) : null;
      const p = await tx.finPayment.create({
        data: { ownerId: r.ownerId, kind: "refund", status: "confirmed", source: "admin", date: isoToDate(r.date), amountMinor: BigInt(r.amountMinor), currency: r.currency, methodId: method?.id ?? null, methodLabel: method?.name ?? null, reference: clean(r.reference, 200), notes: why, idempotencyKey: r.idempotencyKey, registeredById: actor.id ?? null, registeredByName: actor.name ?? null, confirmedById: actor.id ?? null, confirmedAt: new Date() },
      });
      await auditTx(tx, actor, "finance.refund_registered", { type: "Owner", id: r.ownerId }, { paymentId: p.id, amountMinor: r.amountMinor, currency: r.currency, reason: why });
      return p;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new FinanceError("Esta devolución ya se registró.");
    throw e;
  }
}

export async function creditOf(db: Tx | typeof prisma, ownerId: string, currency: string): Promise<number> {
  const payments = await db.finPayment.findMany({
    where: { ownerId, currency, status: "confirmed" },
    select: { kind: true, amountMinor: true, allocations: { where: { reversedAt: null }, select: { paymentAmountMinor: true } } },
  });
  return payments.reduce((s, p) => s + (p.kind === "refund" ? -n(p.amountMinor) : n(p.amountMinor) - p.allocations.reduce((a, x) => a + n(x.paymentAmountMinor), 0)), 0);
}

// ---------------------------------------------------------------------------
// Customer payment notification (from the private barrel panel)
// ---------------------------------------------------------------------------

export async function reportPaymentFromCustomer(
  r: { barrelId: string; ownerId: string; date: IsoDate; amountMinor: number; currency: string; methodId: string | null; reference?: string | null; note?: string | null; proofUrl?: string | null },
  actor: Actor
) {
  assertCurrency(r.currency);
  assertDate(r.date, "fecha del pago");
  if (r.date > todayInArgentina()) throw new FinanceError("La fecha del pago no puede ser futura.");
  if (!Number.isInteger(r.amountMinor) || r.amountMinor <= 0) throw new FinanceError("Indicá el importe pagado.");
  return prisma.$transaction(async (tx) => {
    await lockKey(tx, `report:${r.barrelId}`);
    const assignment = await tx.barrelOwnership.findFirst({ where: { barrelId: r.barrelId, ownerId: r.ownerId, endedAt: null } });
    if (!assignment) throw new FinanceError("Elegí quién realizó el pago.");
    const pending = await tx.finPayment.count({ where: { barrelId: r.barrelId, source: "customer_report", status: "pending" } });
    if (pending >= 5) throw new FinanceError("Ya hay varios pagos informados esperando revisión. La bodega se va a comunicar con vos.");
    const method = r.methodId ? await tx.finPaymentMethod.findFirst({ where: { id: r.methodId, active: true } }) : null;
    const p = await tx.finPayment.create({
      data: {
        ownerId: r.ownerId,
        kind: "payment",
        status: "pending",
        source: "customer_report",
        date: isoToDate(r.date),
        amountMinor: BigInt(r.amountMinor),
        currency: r.currency,
        methodId: method?.id ?? null,
        methodLabel: method?.name ?? null,
        reference: clean(r.reference, 200),
        customerNote: clean(r.note, 1000),
        proofUrl: r.proofUrl ?? null,
        barrelId: r.barrelId,
        registeredByName: "Informado por el cliente",
      },
    });
    await auditTx(tx, actor, "finance.payment_reported", { type: "Owner", id: r.ownerId }, { paymentId: p.id, barrelId: r.barrelId, amountMinor: r.amountMinor, currency: r.currency, hasProof: Boolean(r.proofUrl) });
    return p;
  });
}

// ---------------------------------------------------------------------------
// Payment requests (never create or cancel debt)
// ---------------------------------------------------------------------------

export async function createPaymentRequest(
  r: { ownerId: string; barrelId?: string | null; items: { obligationId: string; amountMinor: number }[]; deadline: IsoDate | null; instructions?: string | null; message?: string | null; issue: boolean },
  actor: Actor
) {
  if (r.deadline) assertDate(r.deadline, "plazo");
  const items = r.items.filter((i) => i.amountMinor > 0);
  if (!items.length) throw new FinanceError("Elegí al menos un concepto con saldo.");
  return prisma.$transaction(async (tx) => {
    const open = await openObligationsTx(tx, r.ownerId, items.map((i) => i.obligationId));
    const currencies = new Set<string>();
    for (const i of items) {
      const o = open.get(i.obligationId);
      if (!o || o.outstanding <= 0 || o.state === "scheduled" || o.state === "cancelled") throw new FinanceError("Solo se pueden solicitar conceptos confirmados con saldo de este cliente.");
      if (!Number.isInteger(i.amountMinor) || i.amountMinor > o.outstanding) throw new FinanceError("El importe solicitado supera el saldo de un concepto.");
      currencies.add(o.currency);
    }
    if (currencies.size !== 1) throw new FinanceError("Una solicitud de pago es en una sola moneda: separá los conceptos por moneda.");
    const total = items.reduce((s, i) => s + i.amountMinor, 0);
    const req = await tx.finPaymentRequest.create({
      data: {
        ownerId: r.ownerId,
        barrelId: r.barrelId ?? null,
        currency: [...currencies][0],
        amountMinor: BigInt(total),
        deadline: r.deadline ? isoToDate(r.deadline) : null,
        instructions: clean(r.instructions),
        message: clean(r.message),
        status: r.issue ? "issued" : "draft",
        issuedAt: r.issue ? new Date() : null,
        createdById: actor.id ?? null,
        items: { create: items.map((i) => ({ obligationId: i.obligationId, amountMinor: BigInt(i.amountMinor) })) },
      },
    });
    await auditTx(tx, actor, "finance.request_created", { type: "Owner", id: r.ownerId }, { requestId: req.id, status: req.status, amountMinor: total, currency: req.currency, deadline: r.deadline, items });
    return req;
  });
}

export async function issuePaymentRequest(id: string, channel: "copy" | "whatsapp" | "email_link" | null, actor: Actor) {
  return prisma.$transaction(async (tx) => {
    const r = await tx.finPaymentRequest.findUnique({ where: { id } });
    if (!r || r.status === "cancelled") throw new FinanceError("Solicitud inexistente o anulada.");
    await tx.finPaymentRequest.update({ where: { id }, data: { status: "issued", issuedAt: r.issuedAt ?? new Date(), shareChannel: channel ?? r.shareChannel } });
    // "shared" means staff opened a share channel; the app cannot know whether it was delivered.
    await auditTx(tx, actor, r.status === "draft" ? "finance.request_issued" : "finance.request_shared", { type: "Owner", id: r.ownerId }, { requestId: id, channel });
  });
}

export async function cancelPaymentRequest(id: string, actor: Actor) {
  return prisma.$transaction(async (tx) => {
    const r = await tx.finPaymentRequest.findUnique({ where: { id } });
    if (!r || r.status === "cancelled") throw new FinanceError("La solicitud ya estaba anulada.");
    await tx.finPaymentRequest.update({ where: { id }, data: { status: "cancelled", cancelledAt: new Date(), cancelledById: actor.id ?? null } });
    // The debt itself is untouched.
    await auditTx(tx, actor, "finance.request_cancelled", { type: "Owner", id: r.ownerId }, { requestId: id });
  });
}

// ---------------------------------------------------------------------------
// Templates, notes, settings, payment methods
// ---------------------------------------------------------------------------

export interface TemplateItemInput {
  conceptId: string;
  qtyMilli: number | null;
  included: boolean;
  installments: number;
  installmentPercents: string | null;
  installmentIntervalMonths: number;
  dueOffsetDays: number | null;
  estimated: boolean;
  note: string | null;
}

export async function saveTemplate(id: string | null, t: { name: string; description?: string | null; appliesTo: string; active: boolean; items: TemplateItemInput[] }, actor: Actor) {
  const name = clean(t.name, 120);
  if (!name) throw new FinanceError("La plantilla necesita un nombre.");
  if (!["barrel", "production"].includes(t.appliesTo)) throw new FinanceError("Ámbito inválido.");
  for (const i of t.items) {
    if (!Number.isInteger(i.installments) || i.installments < 1 || i.installments > 60) throw new FinanceError("Cuotas inválidas (1 a 60).");
    if (i.qtyMilli !== null && (!Number.isInteger(i.qtyMilli) || i.qtyMilli < 0)) throw new FinanceError("Cantidad inválida.");
  }
  return prisma.$transaction(async (tx) => {
    const concepts = await tx.finConcept.count({ where: { id: { in: t.items.map((i) => i.conceptId) } } });
    if (concepts !== new Set(t.items.map((i) => i.conceptId)).size) throw new FinanceError("Concepto inexistente en la plantilla.");
    const data = { name, description: clean(t.description), appliesTo: t.appliesTo, active: t.active };
    const itemsData = t.items.map((i, k) => ({
      conceptId: i.conceptId,
      sortOrder: k,
      quantity: i.qtyMilli === null ? null : milliToDecimal(i.qtyMilli),
      included: i.included,
      installments: i.installments,
      installmentPercents: clean(i.installmentPercents, 200),
      installmentIntervalMonths: Math.max(0, Math.min(24, i.installmentIntervalMonths || 0)),
      dueOffsetDays: i.dueOffsetDays,
      estimated: i.estimated,
      note: clean(i.note, 300),
    }));
    let tpl;
    if (id) {
      // Editing a template never touches obligations already generated from it.
      await tx.finTemplateItem.deleteMany({ where: { templateId: id } });
      tpl = await tx.finTemplate.update({ where: { id }, data: { ...data, items: { create: itemsData } } });
    } else {
      tpl = await tx.finTemplate.create({ data: { ...data, createdById: actor.id ?? null, items: { create: itemsData } } });
    }
    await auditTx(tx, actor, id ? "finance.template_updated" : "finance.template_created", { type: "FinTemplate", id: tpl.id }, { ...data, items: itemsData.length });
    return tpl;
  });
}

export async function addAccountNote(ownerId: string, body: string, actor: Actor) {
  const text = clean(body, 2000);
  if (!text) throw new FinanceError("La nota está vacía.");
  return prisma.$transaction(async (tx) => {
    const note = await tx.finNote.create({ data: { ownerId, body: text, createdById: actor.id ?? null, createdByName: actor.name ?? null } });
    await auditTx(tx, actor, "finance.note_added", { type: "Owner", id: ownerId }, { noteId: note.id });
  });
}

export const SETTING_KEYS = ["payment_instructions", "auto_templates"] as const;

export async function setSetting(key: (typeof SETTING_KEYS)[number], value: string, actor: Actor) {
  if (!SETTING_KEYS.includes(key)) throw new FinanceError("Ajuste inválido.");
  const v = String(value ?? "").trim().slice(0, 4000);
  return prisma.$transaction(async (tx) => {
    const before = await tx.finSetting.findUnique({ where: { key } });
    await tx.finSetting.upsert({ where: { key }, create: { key, value: v, updatedById: actor.id ?? null }, update: { value: v, updatedById: actor.id ?? null } });
    await auditTx(tx, actor, "finance.setting_changed", { type: "FinSetting", id: key }, { before: before?.value ?? null, after: v });
  });
}

/**
 * Which template is applied on its own to the 1st, 2nd–3rd and 4th wine of a barrel
 * (src/lib/finance/auto-charges.ts). "" = none for that wine.
 */
export async function setAutoTemplates(map: Record<"1" | "2" | "4", string>, actor: Actor) {
  const ids = Object.values(map).filter(Boolean);
  if (ids.length) {
    const found = await prisma.finTemplate.count({ where: { id: { in: [...new Set(ids)] }, active: true } });
    if (found !== new Set(ids).size) throw new FinanceError("Elegí plantillas activas.");
  }
  return setSetting("auto_templates", JSON.stringify({ "1": map["1"] ?? "", "2": map["2"] ?? "", "4": map["4"] ?? "" }), actor);
}

export async function savePaymentMethod(id: string | null, m: { name: string; active: boolean; sortOrder?: number }, actor: Actor) {
  const name = clean(m.name, 80);
  if (!name) throw new FinanceError("El medio de pago necesita un nombre.");
  try {
    return await prisma.$transaction(async (tx) => {
      const row = id
        ? await tx.finPaymentMethod.update({ where: { id }, data: { name, active: m.active, sortOrder: m.sortOrder ?? 0 } })
        : await tx.finPaymentMethod.create({ data: { name, active: m.active, sortOrder: m.sortOrder ?? 0 } });
      await auditTx(tx, actor, "finance.payment_method_saved", { type: "FinPaymentMethod", id: row.id }, { name, active: m.active });
      return row;
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new FinanceError("Ya existe un medio de pago con ese nombre.");
    throw e;
  }
}

export { decimalToMilli };
