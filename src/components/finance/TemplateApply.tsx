"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { createChargesAction, type FinState } from "@/lib/actions/finance";
import type { EntryContext, ExistingCharges } from "@/lib/finance/queries";
import { formatMoney } from "@/lib/finance/format";
import { addDays, milliToDecimal, minorToDecimal, parseMoney, parsePercent, parsePercentList, parseQuantity } from "@/lib/finance/money";
import { chargeLine, defaultQuantityMilli, planObligations, yearPeriod, type ShareInput } from "@/lib/finance/rules";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Feedback, newKey } from "./Actions";
import { defaultShares, duplicateReason, suggest } from "./preview-helpers";

export interface TemplateOption {
  id: string;
  name: string;
  appliesTo: string;
  items: { conceptId: string; qtyMilli: number | null; included: boolean; installments: number; installmentPercents: string | null; installmentIntervalMonths: number; dueOffsetDays: number | null; estimated: boolean; note: string | null }[];
}

interface Line {
  include: boolean;
  conceptId: string;
  productionId: string | null;
  qty: string;
  price: string;
  currency: string;
  suggested: { minor: number; currency: string } | null;
  discount: string;
  dueDate: string;
  installments: string;
  percents: string;
  interval: string;
  estimated: boolean;
  periodStart: string | null;
  periodEnd: string | null;
  periodLabel: string | null;
  note: string | null;
}

const dec = (minor: number) => minorToDecimal(minor).replace(".", ",");

export function TemplateApply({ ctx, templates, existing, today, initial }: { ctx: EntryContext; templates: TemplateOption[]; existing: ExistingCharges; today: string; initial: { templateId?: string; barrelId?: string } }) {
  const [opKey, setOpKey] = useState(newKey);
  const [templateId, setTemplateId] = useState(initial.templateId ?? "");
  const initialBarrel = ctx.barrels.find((b) => b.id === initial.barrelId) ?? null;
  const [barrelId, setBarrelId] = useState(initialBarrel?.id ?? "");
  const [productionId, setProductionId] = useState(initialBarrel?.currentProductionId ?? "");
  const [refDate, setRefDate] = useState(today);
  const [shares, setShares] = useState<Record<string, string>>(() => sharesText(initialBarrel));
  // User edits of the preview, valid only for the context they were made in.
  const [edits, setEdits] = useState<{ sig: string; byLine: Record<number, Partial<Line>> }>({ sig: "", byLine: {} });
  const [state, setState] = useState<FinState>({});
  const [pending, start] = useTransition();

  const tpl = templates.find((t) => t.id === templateId) ?? null;
  const barrel = ctx.barrels.find((b) => b.id === barrelId) ?? null;
  const production = barrel?.productions.find((p) => p.id === productionId) ?? null;

  function chooseBarrel(id: string) {
    const b = ctx.barrels.find((x) => x.id === id) ?? null;
    setBarrelId(id);
    setProductionId(b?.currentProductionId ?? "");
    setShares(sharesText(b));
  }

  const shareInputs: ShareInput[] | null = useMemo(() => {
    const e = Object.entries(shares).filter(([, v]) => v.trim());
    if (!e.length) return null;
    const v = e.map(([ownerId, p]) => ({ ownerId, percent: parsePercent(p) }));
    return v.some((x) => x.percent === null) || v.reduce((a, x) => a + x.percent!, 0) !== 10000 ? null : (v as ShareInput[]);
  }, [shares]);

  // The editable preview is derived from the template and its context; edits are layered on top.
  const sig = [templateId, barrelId, productionId, refDate, shareInputs ? JSON.stringify(shareInputs) : ""].join("|");
  const baseLines = useMemo<Line[]>(() => {
    if (!tpl || !barrel) return [];
    const year = Number(refDate.slice(0, 4)) || Number(today.slice(0, 4));
    return tpl.items.flatMap((it) => {
        const c = ctx.concepts.find((x) => x.id === it.conceptId);
        if (!c) return [];
        const prodId = c.attachTo === "production" ? productionId || null : null;
        const prod = prodId ? barrel.productions.find((p) => p.id === prodId) : null;
        const q = it.qtyMilli ?? defaultQuantityMilli(c, { productionLiters: prod?.liters ?? null, bottles: prod?.bottles ?? null });
        const s = suggest(c, { shares: shareInputs, barrelId: barrel.id, productionId: prodId, date: refDate });
        const period = c.billingFrequency === "monthly" ? yearPeriod(year) : null;
        return [{
          include: it.included,
          conceptId: c.id,
          productionId: prodId,
          qty: milliToDecimal(q).replace(".", ","),
          price: s ? dec(s.unitPriceMinor) : "",
          currency: s?.currency ?? "USD",
          suggested: s ? { minor: s.unitPriceMinor, currency: s.currency } : null,
          discount: "",
          dueDate: it.dueOffsetDays !== null ? addDays(refDate, it.dueOffsetDays) : "",
          installments: String(it.installments),
          percents: it.installmentPercents ?? "",
          interval: String(it.installmentIntervalMonths || 1),
          estimated: it.estimated,
          periodStart: period?.start ?? null,
          periodEnd: period?.end ?? null,
          periodLabel: period?.label ?? null,
          note: it.note,
        }];
      });
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const lineEdits = edits.sig === sig ? edits.byLine : {};
  const lines = baseLines.map((l, i) => ({ ...l, ...lineEdits[i] }));

  const setLine = (i: number, p: Partial<Line>) => setEdits({ sig, byLine: { ...lineEdits, [i]: { ...lineEdits[i], ...p } } });

  const computed = lines.map((l) => {
    const c = ctx.concepts.find((x) => x.id === l.conceptId)!;
    const dup = duplicateReason(c, { barrelId: barrel?.id ?? null, productionId: l.productionId, periodStart: l.periodStart, periodEnd: l.periodEnd }, existing);
    const qty = parseQuantity(l.qty);
    const price = parseMoney(l.price);
    const disc = l.discount.trim() ? parseMoney(l.discount) : 0;
    const count = Number(l.installments) || 1;
    const percents = l.percents.trim() ? parsePercentList(l.percents, count) : undefined;
    let error: string | null = null;
    let total = 0;
    if (qty === null || price === null || disc === null) error = "Revisá cantidad, precio y descuento";
    else if (percents === null) error = "Los % de cuotas deben sumar 100";
    else if (!shareInputs) error = "Definí el reparto";
    else {
      try {
        const line = chargeLine(qty, price, disc);
        planObligations(line, shareInputs, { count, percents, firstDueDate: l.dueDate || null, intervalMonths: Number(l.interval) || 1 });
        total = line.totalMinor;
      } catch (e) {
        error = e instanceof Error ? e.message : "Revisá la línea";
      }
    }
    return { c, dup, qty, price, disc, count, percents, error, total };
  });
  const selected = computed.map((x, i) => ({ ...x, l: lines[i] })).filter((x) => x.l.include && !x.dup);
  const totals = new Map<string, number>();
  for (const x of selected) totals.set(x.l.currency, (totals.get(x.l.currency) ?? 0) + x.total);
  const canSubmit = !!barrel && !!shareInputs && selected.length > 0 && selected.every((x) => !x.error);

  function submit() {
    if (!canSubmit || !tpl || !barrel) return;
    start(async () => {
      const res = await createChargesAction(
        { kind: "template", key: opKey, summary: `${tpl.name} · ${barrel.number}` },
        selected.map((x) => ({
          conceptId: x.c.id,
          barrelId: barrel.id,
          productionId: x.l.productionId,
          periodLabel: x.l.periodLabel,
          periodStart: x.l.periodStart,
          periodEnd: x.l.periodEnd,
          qtyMilli: x.qty!,
          unitPriceMinor: x.price!,
          currency: x.l.currency,
          discountMinor: x.disc!,
          issueDate: refDate,
          shares: shareInputs!,
          installments: { count: x.count, percents: x.percents ?? undefined, firstDueDate: x.l.dueDate || null, intervalMonths: Number(x.l.interval) || 1 },
          estimated: x.l.estimated,
          adminNotes: x.l.note,
          templateId: tpl.id,
        }))
      );
      setState(res);
      if (res.ok) setOpKey(newKey());
    });
  }

  const shared = barrel ? barrel.owners.filter((o) => o.active).length > 1 : false;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid sm:grid-cols-4 gap-3">
        <Field label="Plantilla" htmlFor="ta-t"><Select id="ta-t" value={templateId} onChange={(e) => setTemplateId(e.target.value)}><option value="">Elegí…</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
        <Field label="Barrica" htmlFor="ta-b"><Select id="ta-b" value={barrelId} onChange={(e) => chooseBarrel(e.target.value)}><option value="">Elegí…</option>{ctx.barrels.filter((b) => b.owners.some((o) => o.active)).map((b) => <option key={b.id} value={b.id}>{b.number} · {b.owners.filter((o) => o.active).map((o) => o.name).join(", ")}</option>)}</Select></Field>
        <Field label="Vino (para conceptos por vino)" htmlFor="ta-p"><Select id="ta-p" value={productionId} onChange={(e) => setProductionId(e.target.value)} disabled={!barrel}><option value="">Sin vino</option>{barrel?.productions.map((p) => <option key={p.id} value={p.id}>{p.label}{p.current ? " · actual" : ""}</option>)}</Select></Field>
        <Field label="Fecha de referencia" htmlFor="ta-d" hint="Emisión, precio vigente y base de vencimientos"><Input id="ta-d" type="date" value={refDate} onChange={(e) => setRefDate(e.target.value)} /></Field>
      </div>

      {barrel && (
        <fieldset className="border border-line p-3 flex flex-col gap-2 max-w-xl">
          <legend className="px-1 text-[0.65rem] uppercase tracking-[0.16em] text-ink-faint">Responsables (%)</legend>
          {shared && !barrel.responsibility.length && <p className="text-xs text-sev-med">Barrica compartida sin reparto definido: indicá el porcentaje de cada cliente (no se asume partes iguales).</p>}
          {barrel.owners.filter((o) => o.active).map((o) => (
            <label key={o.ownerId} className="flex items-center gap-3 text-sm"><span className="flex-1">{o.name}</span><Input value={shares[o.ownerId] ?? ""} onChange={(e) => setShares((s) => ({ ...s, [o.ownerId]: e.target.value }))} inputMode="decimal" className="!w-24" aria-label={`Porcentaje de ${o.name}`} /></label>
          ))}
          {!shareInputs && <p className="text-xs text-sev-high">Los porcentajes deben sumar 100 %.</p>}
        </fieldset>
      )}

      {lines.length > 0 && (
        <div className="overflow-x-auto border border-line">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-[0.6rem] uppercase tracking-[0.12em] text-ink-faint">
              <tr><th className="px-2 py-2" /><th className="px-2 py-2 text-left">Concepto</th><th className="px-2 py-2">Cantidad</th><th className="px-2 py-2">Precio</th><th className="px-2 py-2">Moneda</th><th className="px-2 py-2">Descuento</th><th className="px-2 py-2">Vence</th><th className="px-2 py-2">Cuotas</th><th className="px-2 py-2">Estimado</th><th className="px-2 py-2 text-right">Total</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lines.map((l, i) => {
                const x = computed[i];
                const manual = l.suggested && (parseMoney(l.price) !== l.suggested.minor || l.currency !== l.suggested.currency);
                return (
                  <tr key={i} className={`align-top ${!l.include || x.dup ? "text-ink-faint" : ""}`}>
                    <td className="px-2 py-1.5"><input type="checkbox" checked={l.include && !x.dup} disabled={!!x.dup} onChange={(e) => setLine(i, { include: e.target.checked })} aria-label={`Incluir ${x.c.name}`} /></td>
                    <td className="px-2 py-1.5 min-w-[170px]">
                      {x.c.name}
                      <span className="block text-xs text-ink-faint">{[l.productionId ? production?.label ?? barrel?.productions.find((p) => p.id === l.productionId)?.label : null, l.periodLabel].filter(Boolean).join(" · ")}</span>
                      {x.dup && <span className="block text-xs text-sev-med">{x.dup}: no se generará</span>}
                      {!x.dup && l.include && x.error && <span className="block text-xs text-sev-high">{x.error}</span>}
                      {!x.dup && !l.suggested && <span className="block text-xs text-sev-med">Sin precio vigente: ingresalo</span>}
                    </td>
                    <td className="px-2 py-1.5"><Input value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} className="!w-20 !py-1" aria-label="Cantidad" /></td>
                    <td className="px-2 py-1.5"><Input value={l.price} onChange={(e) => setLine(i, { price: e.target.value })} className={`!w-24 !py-1 ${manual ? "!border-brass" : ""}`} aria-label="Precio unitario" title={manual ? "Precio modificado para este cargo" : undefined} /></td>
                    <td className="px-2 py-1.5"><Select value={l.currency} onChange={(e) => setLine(i, { currency: e.target.value })} className="!w-20 !py-1" aria-label="Moneda">{["USD", "ARS", "EUR"].map((c) => <option key={c}>{c}</option>)}</Select></td>
                    <td className="px-2 py-1.5"><Input value={l.discount} onChange={(e) => setLine(i, { discount: e.target.value })} placeholder="0" className="!w-20 !py-1" aria-label="Descuento" /></td>
                    <td className="px-2 py-1.5"><Input type="date" value={l.dueDate} onChange={(e) => setLine(i, { dueDate: e.target.value })} className="!py-1" aria-label="Vencimiento" /></td>
                    <td className="px-2 py-1.5"><Input value={l.installments} onChange={(e) => setLine(i, { installments: e.target.value })} className="!w-14 !py-1" aria-label="Cuotas" /></td>
                    <td className="px-2 py-1.5 text-center"><input type="checkbox" checked={l.estimated} onChange={(e) => setLine(i, { estimated: e.target.checked })} aria-label="Estimado" /></td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{x.error ? "—" : formatMoney(x.total, l.currency)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {lines.length > 0 && (
        <div className="flex flex-wrap items-center gap-4">
          <div className="text-sm">{selected.length} concepto(s) · {[...totals.entries()].map(([c, v]) => formatMoney(v, c)).join(" · ") || "—"}</div>
          <Button onClick={submit} disabled={pending || !canSubmit}>{pending ? "Generando…" : "Confirmar y generar"}</Button>
          <Feedback state={state} />
          {state.ok && barrel && <Link className="text-xs underline" href={`/dashboard/finanzas/movimientos?barrica=${barrel.id}`}>Ver los conceptos de la barrica</Link>}
        </div>
      )}
      <p className="text-xs text-ink-faint">Los conceptos marcados como estimados quedan programados y no suman al saldo hasta confirmarlos. Si algo falla, no se registra ninguno (la operación es completa o nada); volver a confirmar no duplica.</p>
    </div>
  );
}

function sharesText(barrel: EntryContext["barrels"][number] | null): Record<string, string> {
  const d = barrel ? defaultShares(barrel) : null;
  return d ? Object.fromEntries(d.map((s) => [s.ownerId, minorToDecimal(s.percent!).replace(/[.,]00$/, "")])) : {};
}
