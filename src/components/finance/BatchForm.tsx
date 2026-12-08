"use client";

import { useMemo, useState, useTransition } from "react";
import { createChargesAction, type FinState } from "@/lib/actions/finance";
import type { EntryContext, ExistingCharges } from "@/lib/finance/queries";
import { formatMoney } from "@/lib/finance/format";
import { milliToDecimal, minorToDecimal, parseMoney, parsePercentList, parseQuantity } from "@/lib/finance/money";
import { chargeLine, defaultQuantityMilli, yearPeriod } from "@/lib/finance/rules";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Feedback, newKey } from "./Actions";
import { defaultShares, duplicateReason, suggest } from "./preview-helpers";

/**
 * Batch generation of a periodic concept (annual maintenance) for many barrels at once. Preview first:
 * eligible barrels, who pays, price, duplicates and overlapping periods; the whole batch is one
 * transactional, idempotent operation (all or nothing; a retry with the same key never duplicates).
 */
export function BatchForm({ ctx, existing, today }: { ctx: EntryContext; existing: ExistingCharges; today: string }) {
  const periodic = ctx.concepts.filter((c) => c.billingFrequency === "monthly" && c.attachTo === "barrel");
  const [opKey, setOpKey] = useState(newKey);
  const [conceptId, setConceptId] = useState(periodic.find((c) => c.key === "maintenance")?.id ?? periodic[0]?.id ?? "");
  const [year, setYear] = useState(String(Number(today.slice(0, 4))));
  const [startMonth, setStartMonth] = useState("1");
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState("");
  const [installments, setInstallments] = useState("1");
  const [instPercents, setInstPercents] = useState("");
  const [interval, setInterval] = useState("1");
  const [excluded, setExcluded] = useState<Record<string, boolean>>({});
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [qty, setQty] = useState("");
  const [state, setState] = useState<FinState>({});
  const [pending, start] = useTransition();

  const concept = periodic.find((c) => c.id === conceptId) ?? null;
  const y = Number(year);
  const period = Number.isInteger(y) && y > 2000 && y < 2200 ? yearPeriod(y, Math.min(12, Math.max(1, Number(startMonth) || 1))) : null;
  const count = Math.max(1, Number(installments) || 1);
  const percents = instPercents.trim() ? parsePercentList(instPercents, count) : undefined;
  const qtyMilli = qty.trim() ? parseQuantity(qty) : concept ? defaultQuantityMilli(concept, {}) : null;

  const rows = useMemo(() => {
    if (!concept || !period) return [];
    return ctx.barrels
      .filter((b) => b.owners.some((o) => o.active))
      .map((b) => {
        const shares = defaultShares(b);
        const s = suggest(concept, { shares, barrelId: b.id, productionId: null, date: issueDate });
        const dup = duplicateReason(concept, { barrelId: b.id, productionId: null, periodStart: period.start, periodEnd: period.end }, existing);
        const over = overrides[b.id];
        const price = over !== undefined && over.trim() ? parseMoney(over) : s?.unitPriceMinor ?? null;
        const problem = dup ?? (!shares ? "Barrica compartida sin reparto definido" : price === null ? (over ? "Precio inválido" : "Sin precio vigente") : null);
        const total = price !== null && qtyMilli !== null ? chargeLine(qtyMilli, price, 0).totalMinor : 0;
        return { b, shares, s, dup, price, problem, total, currency: s?.currency ?? "USD", manual: over !== undefined && over.trim() !== "" && price !== s?.unitPriceMinor };
      });
  }, [concept, period?.start, period?.end, ctx.barrels, existing, issueDate, overrides, qtyMilli]); // eslint-disable-line react-hooks/exhaustive-deps

  const included = rows.filter((r) => !r.problem && !excluded[r.b.id]);
  const totals = new Map<string, number>();
  for (const r of included) totals.set(r.currency, (totals.get(r.currency) ?? 0) + r.total);
  const ownerName = (id: string) => ctx.owners.find((o) => o.id === id)?.name ?? "—";
  const canSubmit = !!concept && !!period && qtyMilli !== null && percents !== null && included.length > 0;

  function submit() {
    if (!canSubmit || !concept || !period) return;
    if (!confirm(`Se generarán ${included.length} cargos de «${concept.name}» (${period.label}). ¿Confirmás?`)) return;
    start(async () => {
      const res = await createChargesAction(
        { kind: "batch", key: opKey, summary: `${concept.name} · ${period.label} · ${included.length} barricas` },
        included.map((r) => ({
          conceptId: concept.id,
          barrelId: r.b.id,
          productionId: null,
          periodLabel: period.label,
          periodStart: period.start,
          periodEnd: period.end,
          qtyMilli: qtyMilli!,
          unitPriceMinor: r.price!,
          currency: r.currency,
          discountMinor: 0,
          issueDate,
          shares: r.shares!,
          installments: { count, percents: percents ?? undefined, firstDueDate: dueDate || null, intervalMonths: Number(interval) || 1 },
          estimated: false,
        }))
      );
      setState(res);
      if (res.ok) {
        setOpKey(newKey());
        setExcluded({});
        setOverrides({});
      }
    });
  }

  if (!periodic.length) return <p className="text-sm text-ink-faint">No hay conceptos periódicos por barrica en el catálogo.</p>;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid sm:grid-cols-4 gap-3">
        <Field label="Concepto" htmlFor="bt-c"><Select id="bt-c" value={conceptId} onChange={(e) => setConceptId(e.target.value)}>{periodic.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Año" htmlFor="bt-y"><Input id="bt-y" value={year} onChange={(e) => setYear(e.target.value)} inputMode="numeric" /></Field>
        <Field label="Mes de inicio" htmlFor="bt-m" hint={period ? `${period.start} a ${period.end}` : "Año inválido"}><Input id="bt-m" type="number" min={1} max={12} value={startMonth} onChange={(e) => setStartMonth(e.target.value)} /></Field>
        <Field label="Cantidad (meses)" htmlFor="bt-q"><Input id="bt-q" value={qty} onChange={(e) => setQty(e.target.value)} placeholder={concept ? milliToDecimal(defaultQuantityMilli(concept, {})).replace(".", ",") : ""} inputMode="decimal" /></Field>
        <Field label="Emisión" htmlFor="bt-i"><Input id="bt-i" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></Field>
        <Field label="Primer vencimiento" htmlFor="bt-d" hint="Vacío = sin fecha"><Input id="bt-d" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
        <Field label="Cuotas" htmlFor="bt-n"><Input id="bt-n" type="number" min={1} max={60} value={installments} onChange={(e) => setInstallments(e.target.value)} /></Field>
        {count > 1 && <Field label="% por cuota · cada (meses)" htmlFor="bt-p"><div className="flex gap-2"><Input id="bt-p" value={instPercents} onChange={(e) => setInstPercents(e.target.value)} placeholder="iguales" /><Input value={interval} onChange={(e) => setInterval(e.target.value)} className="!w-16" aria-label="Meses entre cuotas" /></div></Field>}
      </div>
      {percents === null && <p className="text-sm text-sev-high">Los porcentajes de las cuotas deben sumar 100 %.</p>}

      <div className="overflow-x-auto border border-line">
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-[0.6rem] uppercase tracking-[0.12em] text-ink-faint">
            <tr><th className="px-2 py-2" /><th className="px-2 py-2 text-left">Barrica</th><th className="px-2 py-2 text-left">Responsables</th><th className="px-2 py-2">Precio unitario</th><th className="px-2 py-2 text-right">Total</th><th className="px-2 py-2 text-left">Observación</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.b.id} className={r.problem || excluded[r.b.id] ? "text-ink-faint" : ""}>
                <td className="px-2 py-1.5"><input type="checkbox" checked={!r.problem && !excluded[r.b.id]} disabled={!!r.dup || !r.shares} onChange={(e) => setExcluded((x) => ({ ...x, [r.b.id]: !e.target.checked }))} aria-label={`Incluir ${r.b.number}`} /></td>
                <td className="px-2 py-1.5">{r.b.number}</td>
                <td className="px-2 py-1.5 text-xs">{r.shares ? r.shares.map((s) => `${ownerName(s.ownerId)} ${minorToDecimal(s.percent!).replace(/\.00$/, "")} %`).join(" · ") : r.b.owners.filter((o) => o.active).map((o) => o.name).join(", ")}</td>
                <td className="px-2 py-1.5"><Input value={overrides[r.b.id] ?? (r.s ? minorToDecimal(r.s.unitPriceMinor).replace(".", ",") : "")} onChange={(e) => setOverrides((o) => ({ ...o, [r.b.id]: e.target.value }))} disabled={!!r.dup} className={`!w-24 !py-1 ${r.manual ? "!border-brass" : ""}`} aria-label={`Precio para ${r.b.number}`} /> <span className="text-xs text-ink-faint">{r.currency}</span></td>
                <td className="px-2 py-1.5 text-right tabular-nums">{r.price !== null ? formatMoney(r.total, r.currency) : "—"}</td>
                <td className="px-2 py-1.5 text-xs">{r.problem ? <span className="text-sev-med">{r.problem}{!r.shares && !r.dup ? " — definilo en la barrica" : ""}</span> : r.s?.source && r.s.source !== "catalog" && !r.manual ? "Precio acordado" : r.manual ? "Precio modificado" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <div className="text-sm">{included.length} de {rows.length} barricas · {[...totals.entries()].map(([c, v]) => formatMoney(v, c)).join(" · ") || "—"}</div>
        <Button onClick={submit} disabled={pending || !canSubmit}>{pending ? "Generando…" : "Generar cargos"}</Button>
        <Feedback state={state} />
      </div>
      <p className="text-xs text-ink-faint">Las barricas ya cobradas en ese período (o en uno superpuesto) se excluyen solas. Si una línea falla al guardar, no se registra ninguna; reintentar no duplica.</p>
    </div>
  );
}
