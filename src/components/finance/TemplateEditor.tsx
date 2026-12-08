"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTemplateAction, type FinState } from "@/lib/actions/finance";
import type { CatalogConcept } from "@/lib/finance/queries";
import { milliToDecimal, parsePercentList, parseQuantity } from "@/lib/finance/money";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Feedback } from "./Actions";

export interface TemplateDraft {
  id: string | null;
  name: string;
  description: string;
  appliesTo: string;
  active: boolean;
  items: { conceptId: string; qty: string; included: boolean; installments: string; percents: string; interval: string; dueOffset: string; estimated: boolean; note: string }[];
}

export function TemplateEditor({ initial, concepts }: { initial: TemplateDraft; concepts: Pick<CatalogConcept, "id" | "name" | "active" | "defaultQuantityMilli">[] }) {
  const router = useRouter();
  const [t, setT] = useState(initial);
  const [state, setState] = useState<FinState>({});
  const [pending, start] = useTransition();
  const setItem = (i: number, patch: Partial<TemplateDraft["items"][number]>) => setT((x) => ({ ...x, items: x.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) }));
  const move = (i: number, d: number) => setT((x) => { const items = [...x.items]; const j = i + d; if (j < 0 || j >= items.length) return x; [items[i], items[j]] = [items[j], items[i]]; return { ...x, items }; });

  const problems = t.items.map((it) => {
    if (!it.conceptId) return "Elegí el concepto";
    if (it.qty.trim() && parseQuantity(it.qty) === null) return "Cantidad inválida";
    const n = Number(it.installments);
    if (!Number.isInteger(n) || n < 1 || n > 60) return "Cuotas: 1 a 60";
    if (it.percents.trim() && !parsePercentList(it.percents, n)) return "Los % de cuotas deben sumar 100";
    if (it.dueOffset.trim() && !/^-?\d{1,4}$/.test(it.dueOffset.trim())) return "Días inválidos";
    return null;
  });

  function save() {
    start(async () => {
      const res = await saveTemplateAction(t.id, {
        name: t.name,
        description: t.description || null,
        appliesTo: t.appliesTo,
        active: t.active,
        items: t.items.map((it) => ({
          conceptId: it.conceptId,
          qtyMilli: it.qty.trim() ? parseQuantity(it.qty) : null,
          included: it.included,
          installments: Number(it.installments) || 1,
          installmentPercents: it.percents.trim() || null,
          installmentIntervalMonths: Number(it.interval) || 0,
          dueOffsetDays: it.dueOffset.trim() ? Number(it.dueOffset) : null,
          estimated: it.estimated,
          note: it.note.trim() || null,
        })),
      });
      setState(res);
      if (res.ok) router.push("/dashboard/finanzas/plantillas");
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Nombre" htmlFor="tp-name"><Input id="tp-name" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
        <Field label="Se aplica a" htmlFor="tp-scope"><Select id="tp-scope" value={t.appliesTo} onChange={(e) => setT({ ...t, appliesTo: e.target.value })}><option value="barrel">Una barrica</option><option value="production">Un vino de una barrica</option></Select></Field>
        <label className="flex items-center gap-2 text-sm self-end pb-2"><input type="checkbox" checked={t.active} onChange={(e) => setT({ ...t, active: e.target.checked })} /> Activa</label>
        <div className="sm:col-span-3"><Field label="Descripción" htmlFor="tp-desc"><Textarea id="tp-desc" rows={2} value={t.description} onChange={(e) => setT({ ...t, description: e.target.value })} /></Field></div>
      </div>
      <div className="overflow-x-auto border border-line">
        <table className="w-full text-sm">
          <thead className="bg-surface-2 text-[0.6rem] uppercase tracking-[0.12em] text-ink-faint">
            <tr><th className="px-2 py-2 text-left">Concepto</th><th className="px-2 py-2">Cantidad</th><th className="px-2 py-2">Incluido</th><th className="px-2 py-2">Cuotas</th><th className="px-2 py-2">% cuotas</th><th className="px-2 py-2">Cada (meses)</th><th className="px-2 py-2">Vence (días)</th><th className="px-2 py-2">Estimado</th><th className="px-2 py-2 text-left">Nota</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {t.items.map((it, i) => {
              const c = concepts.find((x) => x.id === it.conceptId);
              return (
                <tr key={i} className="align-top">
                  <td className="px-2 py-1.5">
                    <Select value={it.conceptId} onChange={(e) => setItem(i, { conceptId: e.target.value })} aria-label="Concepto" className="!py-1 min-w-[180px]">
                      <option value="">Elegí…</option>
                      {concepts.filter((x) => x.active || x.id === it.conceptId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </Select>
                    {problems[i] && <span className="block text-xs text-sev-high mt-1">{problems[i]}</span>}
                  </td>
                  <td className="px-2 py-1.5"><Input value={it.qty} onChange={(e) => setItem(i, { qty: e.target.value })} placeholder={c?.defaultQuantityMilli != null ? milliToDecimal(c.defaultQuantityMilli).replace(".", ",") : "auto"} aria-label="Cantidad" className="!w-20 !py-1" /></td>
                  <td className="px-2 py-1.5 text-center"><input type="checkbox" checked={it.included} onChange={(e) => setItem(i, { included: e.target.checked })} aria-label="Incluido por defecto" /></td>
                  <td className="px-2 py-1.5"><Input value={it.installments} onChange={(e) => setItem(i, { installments: e.target.value })} aria-label="Cuotas" className="!w-14 !py-1" /></td>
                  <td className="px-2 py-1.5"><Input value={it.percents} onChange={(e) => setItem(i, { percents: e.target.value })} placeholder="iguales" aria-label="Porcentajes de cuotas" className="!w-24 !py-1" /></td>
                  <td className="px-2 py-1.5"><Input value={it.interval} onChange={(e) => setItem(i, { interval: e.target.value })} aria-label="Meses entre cuotas" className="!w-14 !py-1" /></td>
                  <td className="px-2 py-1.5"><Input value={it.dueOffset} onChange={(e) => setItem(i, { dueOffset: e.target.value })} placeholder="sin" aria-label="Días hasta el vencimiento" className="!w-16 !py-1" /></td>
                  <td className="px-2 py-1.5 text-center"><input type="checkbox" checked={it.estimated} onChange={(e) => setItem(i, { estimated: e.target.checked })} aria-label="Gasto estimado" /></td>
                  <td className="px-2 py-1.5"><Input value={it.note} onChange={(e) => setItem(i, { note: e.target.value })} aria-label="Nota" className="!py-1 min-w-[140px]" /></td>
                  <td className="px-2 py-1.5 whitespace-nowrap text-xs">
                    <button type="button" onClick={() => move(i, -1)} aria-label="Subir" className="px-1">↑</button>
                    <button type="button" onClick={() => move(i, 1)} aria-label="Bajar" className="px-1">↓</button>
                    <button type="button" onClick={() => setT((x) => ({ ...x, items: x.items.filter((_, k) => k !== i) }))} className="px-1 text-sev-high" aria-label="Quitar">✕</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink-faint">«Vence (días)»: días desde la fecha de referencia elegida al aplicar la plantilla; vacío = sin vencimiento. «Cantidad» vacía usa la del concepto (litros del vino, botellas del embotellado o cantidad por defecto). Todo se puede cambiar en la vista previa antes de generar.</p>
      <div className="flex items-center gap-3">
        <Button variant="secondary" onClick={() => setT((x) => ({ ...x, items: [...x.items, { conceptId: "", qty: "", included: true, installments: "1", percents: "", interval: "1", dueOffset: "", estimated: false, note: "" }] }))}>Agregar concepto</Button>
        <Button onClick={save} disabled={pending || !t.name.trim() || problems.some(Boolean)}>Guardar plantilla</Button>
        <Feedback state={state} />
      </div>
    </div>
  );
}
