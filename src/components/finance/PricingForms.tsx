"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveCatalogPricesAction, saveOwnerPricingAction, type FinState } from "@/lib/actions/finance";
import { formatMoney } from "@/lib/finance/format";
import { minorToDecimal, parseMoney, parsePercent } from "@/lib/finance/money";
import { applyDiscountBp } from "@/lib/finance/rules";
import type { OwnerPricingItem } from "@/lib/finance/service";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { SearchSelect, type SearchOption } from "./SearchSelect";
import { th, td } from "./ui";

const CUR = ["USD", "ARS", "EUR"];
const cell = "border border-line-strong bg-surface-2 px-2 py-1.5 text-sm";
const money = (minor: number) => minorToDecimal(minor).replace(".", ",");
const pct = (bp: number) => String(bp / 100).replace(".", ",");

export interface PricingConcept {
  id: string;
  name: string;
  unit: string;
  category: string;
  currency: string;
  currentMinor: number | null;
  /** A future price already scheduled (shown as a note). */
  upcoming: { minor: number; currency: string; from: string } | null;
}

function Notice({ state }: { state: FinState }) {
  if (state.error) return <p role="alert" className="text-sm text-sev-high">{state.error}</p>;
  if (state.notice) return <p role="status" className="text-sm text-ink-soft">{state.notice}</p>;
  return null;
}

/** One table with every concept: edit the prices you want and save them all at once. */
export function GeneralPricesTable({ concepts, today }: { concepts: PricingConcept[]; today: string }) {
  const router = useRouter();
  const initial = () => Object.fromEntries(concepts.map((c) => [c.id, { price: c.currentMinor === null ? "" : money(c.currentMinor), currency: c.currency }]));
  const [rows, setRows] = useState<Record<string, { price: string; currency: string }>>(initial);
  const [from, setFrom] = useState(today);
  const [note, setNote] = useState("");
  const [state, setState] = useState<FinState>({});
  const [pending, start] = useTransition();

  type Change = { conceptId: string; invalid: true } | { conceptId: string; currency: string; unitPriceMinor: number };
  const changes = concepts.flatMap((c): Change[] => {
    const r = rows[c.id];
    if (!r || !r.price.trim()) return [];
    const minor = parseMoney(r.price);
    if (minor === null) return [{ conceptId: c.id, invalid: true }];
    if (minor === c.currentMinor && r.currency === c.currency) return [];
    return [{ conceptId: c.id, currency: r.currency, unitPriceMinor: minor }];
  });
  const invalid = changes.some((c) => "invalid" in c);
  const valid = changes.filter((c): c is { conceptId: string; currency: string; unitPriceMinor: number } => !("invalid" in c));

  function save() {
    start(async () => {
      const r = await saveCatalogPricesAction(valid, from, note);
      setState(r);
      if (r.ok) {
        setNote("");
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto border border-line">
        <table className="w-full text-sm">
          <thead className="bg-surface-2">
            <tr><th className={th}>Concepto</th><th className={th}>Por</th><th className={`${th} text-right`}>Precio vigente</th><th className={th}>Nuevo precio</th></tr>
          </thead>
          <tbody>
            {concepts.map((c) => {
              const r = rows[c.id];
              const minor = r?.price.trim() ? parseMoney(r.price) : null;
              const changed = r && r.price.trim() !== "" && (minor !== c.currentMinor || r.currency !== c.currency);
              const bad = r && r.price.trim() !== "" && minor === null;
              return (
                <tr key={c.id} className={`border-t border-line ${changed ? "bg-brass/10" : ""}`}>
                  <td className={td}>
                    {c.name}
                    {c.category !== c.name && <span className="block text-xs text-ink-faint">{c.category}</span>}
                  </td>
                  <td className={`${td} text-ink-soft`}>{c.unit}</td>
                  <td className={`${td} text-right tabular-nums`}>
                    {c.currentMinor === null ? <span className="text-ink-faint">Sin precio</span> : formatMoney(c.currentMinor, c.currency)}
                    {c.upcoming && <span className="block text-xs text-ink-faint">Desde {c.upcoming.from}: {formatMoney(c.upcoming.minor, c.upcoming.currency)}</span>}
                  </td>
                  <td className={td}>
                    <div className="flex gap-1">
                      <select aria-label={`Moneda de ${c.name}`} className={cell} value={r?.currency ?? c.currency} onChange={(e) => setRows({ ...rows, [c.id]: { ...r, currency: e.target.value } })}>
                        {CUR.map((x) => <option key={x}>{x}</option>)}
                      </select>
                      <input aria-label={`Nuevo precio de ${c.name}`} inputMode="decimal" className={`${cell} w-32 text-right tabular-nums ${bad ? "border-sev-high" : ""}`} value={r?.price ?? ""} onChange={(e) => setRows({ ...rows, [c.id]: { ...r, price: e.target.value } })} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-ink-faint">Rigen desde<input type="date" className={cell} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-ink-faint grow max-w-sm">Nota (opcional)<input className={cell} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: actualización 2027" /></label>
        <Button type="button" disabled={pending || invalid || valid.length === 0} onClick={save}>
          {pending ? "Guardando…" : valid.length ? `Guardar ${valid.length === 1 ? "1 cambio" : `${valid.length} cambios`}` : "Sin cambios"}
        </Button>
        {valid.length > 0 && !pending && <button type="button" className="text-xs text-ink-faint underline" onClick={() => setRows(initial())}>Descartar</button>}
      </div>
      {invalid && <p className="text-xs text-sev-high">Hay precios con formato inválido (usá, por ejemplo, 1.250,50).</p>}
      <Notice state={state} />
    </div>
  );
}

type Kind = "general" | "price" | "discount";
export interface OwnerPricingInitial {
  generalBp: number | null;
  items: { conceptId: string; currency: string | null; unitPriceMinor: number | null; discountBp: number | null }[];
}

/** Picks the customer whose special prices are edited (navigates to ?cliente=…). */
export function OwnerPicker({ owners, value }: { owners: SearchOption[]; value: string }) {
  const router = useRouter();
  return <SearchSelect id="sp-owner" value={value} options={owners} placeholder="Escribí el nombre del cliente…" onChange={(id) => router.push(`/dashboard/finanzas/catalogo/especiales?cliente=${id}`)} />;
}

/**
 * Special prices of one customer: a general discount for everything and, per concept, the general
 * price, a fixed special price or a percent discount. Shows what each concept ends up costing.
 */
export function OwnerPricingEditor({ ownerId, ownerName, concepts, initial, canEdit }: { ownerId: string; ownerName: string; concepts: PricingConcept[]; initial: OwnerPricingInitial; canEdit: boolean }) {
  const router = useRouter();
  const start0 = () => {
    const by = new Map(initial.items.map((i) => [i.conceptId, i]));
    return Object.fromEntries(concepts.map((c) => {
      const i = by.get(c.id);
      if (i?.discountBp != null) return [c.id, { kind: "discount" as Kind, value: pct(i.discountBp), currency: c.currency }];
      if (i?.unitPriceMinor != null) return [c.id, { kind: "price" as Kind, value: money(i.unitPriceMinor), currency: i.currency ?? c.currency }];
      return [c.id, { kind: "general" as Kind, value: "", currency: c.currency }];
    }));
  };
  const [general, setGeneral] = useState(initial.generalBp === null ? "" : pct(initial.generalBp));
  const [rows, setRows] = useState<Record<string, { kind: Kind; value: string; currency: string }>>(start0);
  const [state, setState] = useState<FinState>({});
  const [pending, start] = useTransition();

  const generalBp = general.trim() ? parsePercent(general) : null;
  const generalBad = general.trim() !== "" && generalBp === null;
  const set = (id: string, patch: Partial<{ kind: Kind; value: string; currency: string }>) => setRows({ ...rows, [id]: { ...rows[id], ...patch } });

  const lines = concepts.map((c) => {
    const r = rows[c.id];
    let final: { minor: number; currency: string } | null = null;
    let error = false;
    let how = "Precio general";
    if (r.kind === "general") {
      if (c.currentMinor !== null) final = { minor: generalBp ? applyDiscountBp(c.currentMinor, generalBp) : c.currentMinor, currency: c.currency };
      if (generalBp) how = `General − ${pct(generalBp)} %`;
    } else if (r.kind === "discount") {
      const bp = parsePercent(r.value);
      error = bp === null;
      if (bp !== null && c.currentMinor !== null) final = { minor: applyDiscountBp(c.currentMinor, bp), currency: c.currency };
      how = bp !== null ? `General − ${pct(bp)} %` : "Descuento";
    } else {
      const m = parseMoney(r.value);
      error = m === null;
      if (m !== null) final = { minor: m, currency: r.currency };
      how = "Precio especial";
    }
    return { c, r, final, error, how };
  });
  const hasErrors = generalBad || lines.some((l) => l.error);
  const special = lines.filter((l) => l.r.kind !== "general").length;

  function save() {
    const items = lines.flatMap(({ c, r }): OwnerPricingItem[] => {
      if (r.kind === "discount") return [{ conceptId: c.id, kind: "discount", discountBp: parsePercent(r.value)! }];
      if (r.kind === "price") return [{ conceptId: c.id, kind: "price", currency: r.currency, unitPriceMinor: parseMoney(r.value)! }];
      return [];
    });
    start(async () => {
      const res = await saveOwnerPricingAction(ownerId, { generalBp, items });
      setState(res);
      if (res.ok) router.refresh();
    });
  }

  function clearAll() {
    setGeneral("");
    setRows(Object.fromEntries(concepts.map((c) => [c.id, { kind: "general" as Kind, value: "", currency: c.currency }])));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3 border border-line bg-surface-2 px-4 py-3">
        <label className="flex flex-col gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-ink-faint">
          Descuento general para {ownerName}
          <span className="flex items-center gap-1">
            <Input aria-label="Descuento general (%)" inputMode="decimal" className={`!w-24 text-right ${generalBad ? "!border-sev-high" : ""}`} value={general} onChange={(e) => setGeneral(e.target.value)} placeholder="0" disabled={!canEdit} />
            <span className="text-sm text-ink">%</span>
          </span>
        </label>
        <p className="text-xs text-ink-soft max-w-md">Se aplica a todos los conceptos que estén en «Precio general». Un precio especial o un descuento propio de un concepto reemplaza al descuento general.</p>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full text-sm">
          <thead className="bg-surface-2">
            <tr><th className={th}>Concepto</th><th className={`${th} text-right`}>Precio general</th><th className={th}>Para este cliente</th><th className={th}>Valor</th><th className={`${th} text-right`}>Queda en</th></tr>
          </thead>
          <tbody>
            {lines.map(({ c, r, final, error, how }) => (
              <tr key={c.id} className={`border-t border-line ${r.kind !== "general" ? "bg-brass/10" : ""}`}>
                <td className={td}>{c.name}<span className="block text-xs text-ink-faint">por {c.unit.toLowerCase()}</span></td>
                <td className={`${td} text-right tabular-nums text-ink-soft`}>{c.currentMinor === null ? "—" : formatMoney(c.currentMinor, c.currency)}</td>
                <td className={td}>
                  <select aria-label={`Precio de ${c.name} para este cliente`} className={cell} value={r.kind} disabled={!canEdit} onChange={(e) => set(c.id, { kind: e.target.value as Kind, value: e.target.value === "price" && c.currentMinor !== null ? money(c.currentMinor) : "" })}>
                    <option value="general">Precio general</option>
                    <option value="price">Precio especial</option>
                    <option value="discount">% de descuento</option>
                  </select>
                </td>
                <td className={td}>
                  {r.kind === "price" && (
                    <div className="flex gap-1">
                      <select aria-label={`Moneda de ${c.name}`} className={cell} value={r.currency} disabled={!canEdit} onChange={(e) => set(c.id, { currency: e.target.value })}>{CUR.map((x) => <option key={x}>{x}</option>)}</select>
                      <input aria-label={`Precio especial de ${c.name}`} inputMode="decimal" className={`${cell} w-28 text-right tabular-nums ${error ? "border-sev-high" : ""}`} value={r.value} disabled={!canEdit} onChange={(e) => set(c.id, { value: e.target.value })} />
                    </div>
                  )}
                  {r.kind === "discount" && (
                    <span className="flex items-center gap-1">
                      <input aria-label={`Descuento de ${c.name} (%)`} inputMode="decimal" className={`${cell} w-20 text-right ${error ? "border-sev-high" : ""}`} value={r.value} disabled={!canEdit} onChange={(e) => set(c.id, { value: e.target.value })} placeholder="10" />
                      <span>%</span>
                    </span>
                  )}
                </td>
                <td className={`${td} text-right tabular-nums`}>
                  {final ? <span className={final.minor !== c.currentMinor || final.currency !== c.currency ? "font-medium" : ""}>{formatMoney(final.minor, final.currency)}</span> : <span className="text-ink-faint">—</span>}
                  <span className="block text-xs text-ink-faint">{how}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={pending || hasErrors} onClick={save}>{pending ? "Guardando…" : "Guardar precios especiales"}</Button>
          {(special > 0 || general.trim()) && <button type="button" className="text-xs text-ink-faint underline" onClick={clearAll}>Volver todo al precio general</button>}
          {hasErrors && <span className="text-xs text-sev-high">Revisá los valores marcados.</span>}
        </div>
      )}
      <p className="text-xs text-ink-faint">Solo afecta a los cargos que se generen de ahora en adelante: los ya generados no cambian. En cada cargo el precio se puede seguir cambiando a mano.</p>
      <Notice state={state} />
    </div>
  );
}
