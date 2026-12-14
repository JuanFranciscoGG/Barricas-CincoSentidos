"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { SearchSelect } from "./SearchSelect";
import Link from "next/link";
import { createChargesAction, suggestPriceAction, type FinState } from "@/lib/actions/finance";
import type { EntryContext } from "@/lib/finance/queries";
import { formatMoney } from "@/lib/finance/format";
import { milliToDecimal, minorToDecimal, parseMoney, parsePercent, parsePercentList, parseQuantity } from "@/lib/finance/money";
import { chargeLine, defaultQuantityMilli, planObligations, PRICE_SOURCE_LABELS, yearPeriod, type PriceSource, type ShareInput } from "@/lib/finance/rules";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Feedback, newKey } from "./Actions";

const CURRENCIES = ["USD", "ARS", "EUR"];

export function ChargeForm({ ctx, today, initial, mode = "charge" }: { ctx: EntryContext; today: string; initial: { ownerId?: string; barrelId?: string; productionId?: string; conceptId?: string }; mode?: "charge" | "opening" }) {
  const opening = mode === "opening";
  const [opKey, setOpKey] = useState(newKey);
  // Owner / barrel / wine / concept and their cascading defaults, computed once for the initial
  // values and then from the change handlers (never from effects).
  const [init] = useState(() => cascade(ctx, opening, today, EMPTY_SEL, { ownerId: initial.ownerId ?? "", barrelId: initial.barrelId ?? "", conceptId: initial.conceptId ?? "", productionId: initial.productionId ?? "" }));
  const [ownerId, setOwnerId] = useState(init.ownerId);
  const ownerBarrels = useMemo(() => ctx.barrels.filter((b) => b.owners.some((o) => o.ownerId === ownerId)), [ctx.barrels, ownerId]);
  const [barrelId, setBarrelId] = useState(init.barrelId);
  const barrel = ctx.barrels.find((b) => b.id === barrelId) ?? null;
  const [productionId, setProductionId] = useState(init.productionId);
  const production = barrel?.productions.find((p) => p.id === productionId) ?? null;
  const [conceptId, setConceptId] = useState(init.conceptId);
  const concept = ctx.concepts.find((c) => c.id === conceptId) ?? null;
  const [label, setLabel] = useState(opening ? `Saldo inicial al ${today.split("-").reverse().join("/")}` : "");
  const [description, setDescription] = useState("");
  const [qty, setQty] = useState(init.qty ?? "1");
  const [price, setPrice] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [priceInfo, setPriceInfo] = useState<{ source: string; catalog: number | null; catalogCurrency: string | null; version: number | null; suggested: number; suggestedCurrency: string; discountBp: number | null } | null>(null);
  const [discount, setDiscount] = useState("");
  const [discountPct, setDiscountPct] = useState("");
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState("");
  const [installments, setInstallments] = useState("1");
  const [instPercents, setInstPercents] = useState("");
  const [interval, setInterval] = useState("1");
  const [estimated, setEstimated] = useState(false);
  const [periodStart, setPeriodStart] = useState(init.period?.start ?? "");
  const [periodEnd, setPeriodEnd] = useState(init.period?.end ?? "");
  const [periodLabel, setPeriodLabel] = useState(init.period?.label ?? "");
  const [shareMode, setShareMode] = useState<"percent" | "fixed">("percent");
  const [shares, setShares] = useState<Record<string, string>>(init.shares ?? {});
  const [adminNotes, setAdminNotes] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [state, setState] = useState<FinState>({});
  const [pending, start] = useTransition();

  const activeOwners = barrel ? barrel.owners.filter((o) => o.active) : [];
  const sharedBarrel = activeOwners.length > 1;

  function select(next: Partial<Selection>) {
    const prev = { ownerId, barrelId, conceptId, productionId };
    const c = cascade(ctx, opening, today, prev, next);
    setOwnerId(c.ownerId);
    setBarrelId(c.barrelId);
    setConceptId(c.conceptId);
    setProductionId(c.productionId);
    if (c.shares) {
      setShares(c.shares);
      setShareMode("percent");
    }
    if (c.qty) setQty(c.qty);
    if (c.clearLabel && (!label || ctx.concepts.some((x) => x.name === label))) setLabel("");
    if (c.period) {
      setPeriodStart((s) => s || c.period!.start);
      setPeriodEnd((s) => s || c.period!.end);
      setPeriodLabel((s) => s || c.period!.label);
    }
    if (!c.conceptId) setPriceInfo(null);
  }

  // Suggested price (catalog / agreement) for the concept in this context (set asynchronously).
  useEffect(() => {
    if (!concept) return;
    let alive = true;
    suggestPriceAction(concept.id, { ownerId, barrelId: barrelId || null, productionId: productionId || null, date: issueDate }).then((p) => {
      if (!alive) return;
      if (!p) {
        setPriceInfo(null);
        return;
      }
      setPrice(minorToDecimal(p.unitPriceMinor).replace(".", ","));
      setCurrency(p.currency);
      setPriceInfo({ source: p.source, catalog: p.catalogUnitPriceMinor, catalogCurrency: p.catalogCurrency, version: p.version, suggested: p.unitPriceMinor, suggestedCurrency: p.currency, discountBp: p.discountBp });
    });
    return () => {
      alive = false;
    };
  }, [conceptId, ownerId, barrelId, productionId, issueDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const qtyMilli = parseQuantity(qty);
  const unitMinor = parseMoney(price);
  const original = qtyMilli !== null && unitMinor !== null ? chargeLine(qtyMilli, unitMinor, 0).originalMinor : null;
  const pct = discountPct ? parsePercent(discountPct) : null;
  const discountMinor = discount ? parseMoney(discount) : pct !== null && original !== null ? Math.round((original * pct) / 10000) : 0;
  const overridden = priceInfo && (unitMinor !== priceInfo.suggested || currency !== priceInfo.suggestedCurrency);

  const shareInputs: ShareInput[] | null = useMemo(() => {
    const entries = Object.entries(shares).filter(([, v]) => v.trim() !== "");
    if (!entries.length) return null;
    if (shareMode === "percent") {
      const vals = entries.map(([ownerId, v]) => ({ ownerId, percent: parsePercent(v) }));
      return vals.some((v) => v.percent === null) ? null : (vals as ShareInput[]);
    }
    const vals = entries.map(([ownerId, v]) => ({ ownerId, fixedMinor: parseMoney(v) }));
    return vals.some((v) => v.fixedMinor === null) ? null : (vals as ShareInput[]);
  }, [shares, shareMode]);

  const count = Math.max(1, Number(installments) || 1);
  const percents = parsePercentList(instPercents, count);

  let preview: ReturnType<typeof planObligations> | null = null;
  let previewError = "";
  try {
    if (original === null) previewError = "Completá cantidad y precio.";
    else if (discountMinor === null) previewError = "Descuento inválido.";
    else if (!shareInputs) previewError = "Indicá el reparto entre responsables.";
    else if (!percents) previewError = "Los porcentajes de las cuotas deben sumar 100 %.";
    else preview = planObligations({ originalMinor: original, discountMinor }, shareInputs, { count, percents: instPercents.trim() ? percents : undefined, firstDueDate: dueDate || null, intervalMonths: Number(interval) || 1 });
  } catch (e) {
    previewError = e instanceof Error ? e.message : "Revisá los datos.";
  }

  const ownerName = (id: string) => ctx.owners.find((o) => o.id === id)?.name ?? ctx.barrels.flatMap((b) => b.owners).find((o) => o.ownerId === id)?.name ?? "—";

  function submit() {
    if (!preview || qtyMilli === null || unitMinor === null || discountMinor === null || !shareInputs) return;
    start(async () => {
      const res = await createChargesAction({ kind: opening ? "opening" : "charge", key: opKey }, [
        {
          conceptId: concept?.id ?? null,
          label: label.trim() || null,
          description: description.trim() || null,
          barrelId: barrelId || null,
          productionId: productionId || null,
          periodLabel: periodLabel.trim() || null,
          periodStart: periodStart || null,
          periodEnd: periodEnd || null,
          qtyMilli,
          unitPriceMinor: unitMinor,
          currency,
          discountMinor,
          issueDate,
          shares: shareInputs,
          installments: { count, percents: instPercents.trim() ? percents! : undefined, firstDueDate: dueDate || null, intervalMonths: Number(interval) || 1 },
          estimated,
          adminNotes: adminNotes.trim() || null,
          customerNotes: customerNotes.trim() || null,
        },
      ]);
      setState(res);
      if (res.ok) {
        setOpKey(newKey()); // a new charge from here on is a new operation
        setDiscount("");
        setDiscountPct("");
        setAdminNotes("");
        setCustomerNotes("");
        setDescription("");
      }
    });
  }

  const periodic = concept?.billingFrequency === "monthly";

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-6 items-start">
      <div className="flex flex-col gap-5">
        <fieldset className="grid sm:grid-cols-3 gap-3">
          <legend className="sr-only">Cliente y destino</legend>
          <Field label="1 · Cliente (responsable)" htmlFor="cf-owner">
            <SearchSelect id="cf-owner" value={ownerId} onChange={(id) => select({ ownerId: id })} placeholder="Escribí para buscar…" options={ctx.owners.map((o) => ({ id: o.id, label: `${o.name}${o.status !== "active" ? " (inactivo)" : ""}`, hint: o.hint }))} />
          </Field>
          <Field label="2 · Barrica" htmlFor="cf-barrel" hint={ownerId && ownerBarrels.length === 0 ? "Este cliente no tiene barricas." : undefined}>
            <Select id="cf-barrel" value={barrelId} onChange={(e) => select({ barrelId: e.target.value })} disabled={!ownerId}>
              <option value="">Sin barrica (concepto general)</option>
              {ownerBarrels.map((b) => <option key={b.id} value={b.id}>{b.number}{b.owners.find((o) => o.ownerId === ownerId)?.active ? "" : " (ya no es cliente)"}</option>)}
            </Select>
          </Field>
          <Field label="Vino (producción)" htmlFor="cf-prod">
            <Select id="cf-prod" value={productionId} onChange={(e) => select({ productionId: e.target.value })} disabled={!barrel}>
              <option value="">— de la barrica, no de un vino —</option>
              {barrel?.productions.map((p) => <option key={p.id} value={p.id}>{p.label}{p.current ? " · actual" : " · anterior"}</option>)}
            </Select>
          </Field>
        </fieldset>

        <fieldset className="grid sm:grid-cols-3 gap-3">
          <legend className="sr-only">Concepto</legend>
          <Field label="3 · Concepto" htmlFor="cf-concept">
            <Select id="cf-concept" value={conceptId} onChange={(e) => select({ conceptId: e.target.value })}>
              <option value="">{opening ? "Saldo inicial (sin concepto de catálogo)" : "Concepto personalizado…"}</option>
              {ctx.concepts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label={concept ? "Texto visible (opcional)" : "Nombre del concepto"} htmlFor="cf-label" hint={concept ? `Por defecto: «${concept.name}»` : undefined}>
              <Input id="cf-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={concept?.name ?? "Ej.: Etiqueta personalizada"} />
            </Field>
          </div>
        </fieldset>

        {periodic && (
          <fieldset className="grid sm:grid-cols-3 gap-3">
            <legend className="sr-only">Período</legend>
            <Field label="Período desde" htmlFor="cf-ps"><Input id="cf-ps" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} /></Field>
            <Field label="Hasta" htmlFor="cf-pe"><Input id="cf-pe" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} /></Field>
            <Field label="Nombre del período" htmlFor="cf-pl"><Input id="cf-pl" value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} placeholder="Año 2027" /></Field>
          </fieldset>
        )}

        <fieldset className="grid sm:grid-cols-4 gap-3">
          <legend className="sr-only">Importe</legend>
          <Field label="Cantidad" htmlFor="cf-qty" hint={concept ? `Unidad: ${UNIT[concept.unit] ?? concept.unit}${production?.bottlesEstimated && concept.quantitySource === "bottling_bottles" ? " · botellas estimadas" : ""}` : "Decimales con coma"}>
            <Input id="cf-qty" value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" />
          </Field>
          <Field label="4 · Precio unitario" htmlFor="cf-price" hint={priceInfo ? (overridden ? "Precio modificado para este cargo (el catálogo no cambia)" : `${PRICE_SOURCE_LABELS[priceInfo.source as PriceSource]}${priceInfo.discountBp ? ` ${String(priceInfo.discountBp / 100).replace(".", ",")} %` : ""}${priceInfo.version ? ` · v${priceInfo.version}` : ""}`) : concept ? "El concepto no tiene precio vigente" : undefined}>
            <Input id="cf-price" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" className={overridden ? "!border-brass" : ""} />
          </Field>
          <Field label="Moneda" htmlFor="cf-cur">
            <Select id="cf-cur" value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select>
          </Field>
          <Field label="Descuento" htmlFor="cf-disc" hint="Importe, o % abajo">
            <Input id="cf-disc" value={discount} onChange={(e) => { setDiscount(e.target.value); setDiscountPct(""); }} inputMode="decimal" placeholder="0" />
          </Field>
          <Field label="Descuento %" htmlFor="cf-discp"><Input id="cf-discp" value={discountPct} onChange={(e) => { setDiscountPct(e.target.value); setDiscount(""); }} inputMode="decimal" placeholder="0" /></Field>
          <Field label="Fecha de emisión" htmlFor="cf-issue"><Input id="cf-issue" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></Field>
          <Field label="5 · Vencimiento" htmlFor="cf-due" hint="Vacío = sin fecha (nunca figura vencido)"><Input id="cf-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
          <Field label="Cuotas" htmlFor="cf-inst"><Input id="cf-inst" type="number" min={1} max={60} value={installments} onChange={(e) => setInstallments(e.target.value)} /></Field>
          {count > 1 && (
            <>
              <Field label="% por cuota" htmlFor="cf-instp" hint="Ej.: 50,50 — vacío = partes iguales"><Input id="cf-instp" value={instPercents} onChange={(e) => setInstPercents(e.target.value)} /></Field>
              <Field label="Cada (meses)" htmlFor="cf-int"><Input id="cf-int" type="number" min={0} max={24} value={interval} onChange={(e) => setInterval(e.target.value)} /></Field>
            </>
          )}
        </fieldset>

        {!opening && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={estimated} onChange={(e) => setEstimated(e.target.checked)} className="mt-1" />
            <span>
              <span className="font-medium">Gasto futuro estimado</span>
              <span className="block text-xs text-ink-faint">Queda «programado»: se muestra aparte y no suma al saldo hasta que lo confirmes.</span>
            </span>
          </label>
        )}

        {barrel && (
          <fieldset className="border border-line p-3 flex flex-col gap-2">
            <legend className="px-1 text-[0.65rem] uppercase tracking-[0.16em] text-ink-faint">Responsables {sharedBarrel ? "· barrica compartida" : ""}</legend>
            {sharedBarrel && !barrel.responsibility.length && <p className="text-xs text-sev-med">Esta barrica tiene varios clientes y no tiene reparto definido: indicá quién paga y cuánto (no se asume partes iguales).</p>}
            <div className="flex gap-3 text-xs">
              <label className="flex items-center gap-1"><input type="radio" checked={shareMode === "percent"} onChange={() => { setShareMode("percent"); setShares(ownerId ? { [ownerId]: "100" } : {}); }} /> Porcentajes</label>
              <label className="flex items-center gap-1"><input type="radio" checked={shareMode === "fixed"} onChange={() => { setShareMode("fixed"); setShares({}); }} /> Importes fijos</label>
            </div>
            {barrel.owners.filter((o) => o.active || shares[o.ownerId]).map((o) => (
              <label key={o.ownerId} className="flex items-center gap-3 text-sm">
                <span className="flex-1">{o.name}{!o.active && <span className="text-ink-faint"> (ex cliente)</span>}</span>
                <Input value={shares[o.ownerId] ?? ""} onChange={(e) => setShares((s) => ({ ...s, [o.ownerId]: e.target.value }))} inputMode="decimal" placeholder={shareMode === "percent" ? "%" : currency} className="!w-28" />
              </label>
            ))}
          </fieldset>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Nota para el cliente (opcional)" htmlFor="cf-cn"><Textarea id="cf-cn" rows={2} value={customerNotes} onChange={(e) => setCustomerNotes(e.target.value)} /></Field>
          <Field label="Nota interna (opcional)" htmlFor="cf-an"><Textarea id="cf-an" rows={2} value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)} /></Field>
          <Field label="Descripción (opcional)" htmlFor="cf-desc"><Input id="cf-desc" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        </div>
      </div>

      <aside className="lg:sticky lg:top-4 border border-line border-t-2 border-t-ink bg-surface p-4 flex flex-col gap-3">
        <div className="text-[0.62rem] uppercase tracking-[0.16em] text-ink-faint">Vista previa</div>
        <div className="text-sm">{label.trim() || concept?.name || "—"}</div>
        {original !== null && (
          <dl className="text-sm grid grid-cols-2 gap-y-1">
            <dt className="text-ink-faint">Importe</dt><dd className="text-right tabular-nums">{formatMoney(original, currency)}</dd>
            {!!discountMinor && <><dt className="text-ink-faint">Descuento</dt><dd className="text-right tabular-nums">− {formatMoney(discountMinor, currency)}</dd></>}
            <dt className="font-medium">Total</dt><dd className="text-right tabular-nums font-medium">{formatMoney(original - (discountMinor ?? 0), currency)}</dd>
          </dl>
        )}
        {previewError && <p className="text-xs text-sev-med">{previewError}</p>}
        {preview && (
          <ul className="text-xs divide-y divide-line border-t border-line">
            {preview.map((p) => (
              <li key={`${p.ownerId}-${p.installmentNo}`} className="py-1.5 flex justify-between gap-2">
                <span>{ownerName(p.ownerId)}{p.installmentCount > 1 ? ` · cuota ${p.installmentNo}/${p.installmentCount}` : ""}<span className="block text-ink-faint">{p.dueDate ? `Vence ${p.dueDate.split("-").reverse().join("/")}` : "Sin vencimiento"}{estimated ? " · estimado" : ""}</span></span>
                <span className="tabular-nums">{formatMoney(p.amountMinor, currency)}</span>
              </li>
            ))}
          </ul>
        )}
        <Button onClick={submit} disabled={pending || !preview || !ownerId || (!concept && !label.trim())}>{pending ? "Guardando…" : opening ? "Registrar saldo inicial" : "Confirmar cargo"}</Button>
        <Feedback state={state} />
        {state.ok && ownerId && <Link href={`/dashboard/finanzas/cuentas/${ownerId}`} className="text-xs text-brass-strong underline">Ver la cuenta del cliente</Link>}
      </aside>
    </div>
  );
}

const UNIT: Record<string, string> = { barrel: "barrica", liter: "litros", month: "meses", bottle: "botellas", unit: "unidades" };

interface Selection {
  ownerId: string;
  barrelId: string;
  conceptId: string;
  productionId: string;
}
const EMPTY_SEL: Selection = { ownerId: "", barrelId: "", conceptId: "", productionId: "" };

/**
 * Cascading defaults when owner, barrel, wine or concept change:
 *  - owner: keep the barrel only if it belongs to the owner (a single barrel is preselected);
 *  - barrel / concept: default wine = the current one for production concepts;
 *  - barrel / owner: shares = the barrel's configured split, else 100 % to the selected owner;
 *  - concept / wine: default quantity, and the current year for periodic concepts.
 */
function cascade(ctx: EntryContext, opening: boolean, today: string, prev: Selection, next: Partial<Selection>) {
  const ownerId = next.ownerId ?? prev.ownerId;
  let barrelId = next.barrelId ?? prev.barrelId;
  if (ownerId !== prev.ownerId) {
    const ob = ctx.barrels.filter((b) => b.owners.some((o) => o.ownerId === ownerId));
    if (barrelId && !ob.some((b) => b.id === barrelId)) barrelId = ob.length === 1 ? ob[0].id : "";
    else if (!barrelId && ob.length === 1 && !opening) barrelId = ob[0].id;
  }
  const conceptId = next.conceptId ?? prev.conceptId;
  const barrel = ctx.barrels.find((b) => b.id === barrelId) ?? null;
  const concept = ctx.concepts.find((c) => c.id === conceptId) ?? null;
  let productionId = next.productionId ?? prev.productionId;
  if (next.productionId === undefined && (barrelId !== prev.barrelId || conceptId !== prev.conceptId)) {
    if (!barrel) productionId = "";
    else if (!(productionId && barrel.productions.some((p) => p.id === productionId))) productionId = concept?.attachTo === "production" ? (barrel.currentProductionId ?? "") : "";
  }
  const out: Selection & { shares?: Record<string, string>; qty?: string; clearLabel?: boolean; period?: { start: string; end: string; label: string } } = { ownerId, barrelId, conceptId, productionId };
  if (ownerId !== prev.ownerId || barrelId !== prev.barrelId) {
    if (barrel && barrel.responsibility.length && barrel.responsibility.some((r) => r.ownerId === ownerId)) {
      out.shares = Object.fromEntries(barrel.responsibility.map((r) => [r.ownerId, minorToDecimal(r.percent).replace(/[.]00$/, "")]));
    } else if (ownerId) out.shares = { [ownerId]: "100" };
  }
  if (concept && (conceptId !== prev.conceptId || productionId !== prev.productionId)) {
    const production = barrel?.productions.find((p) => p.id === productionId) ?? null;
    out.qty = milliToDecimal(defaultQuantityMilli(concept, { productionLiters: production?.liters ?? null, bottles: production?.bottles ?? null })).replace(".", ",");
    out.clearLabel = !opening;
    if (concept.billingFrequency === "monthly") out.period = yearPeriod(Number(today.slice(0, 4)));
  }
  return out;
}
