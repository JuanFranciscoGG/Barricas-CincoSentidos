"use client";

import { useActionState, useState } from "react";
import { addPriceAction, saveConceptAction, savePaymentMethodAction, setAgreementAction, setInstructionsAction, type FinState } from "@/lib/actions/finance";
import type { CatalogConcept } from "@/lib/finance/queries";
import { milliToDecimal } from "@/lib/finance/money";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Feedback } from "./Actions";
import { CATEGORY_LABELS, UNIT_LABELS, ATTACH_LABELS, FREQ_LABELS, TRIGGER_LABELS, QSOURCE_LABELS } from "./catalog-labels";

export { CATEGORY_LABELS, UNIT_LABELS, ATTACH_LABELS, FREQ_LABELS, TRIGGER_LABELS, QSOURCE_LABELS };

const CUR = ["USD", "ARS", "EUR"];

const opts = (m: Record<string, string>) => Object.entries(m).map(([k, v]) => <option key={k} value={k}>{v}</option>);

export function ConceptForm({ concept, today, onDone }: { concept?: CatalogConcept; today: string; onDone?: () => void }) {
  const [state, action, pending] = useActionState(async (p: FinState, fd: FormData) => {
    const r = await saveConceptAction(p, fd);
    if (r.ok) onDone?.();
    return r;
  }, {});
  const c = concept;
  return (
    <form action={action} className="grid sm:grid-cols-3 gap-3 border border-line p-4 bg-surface">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="Nombre" htmlFor={`cn-${c?.id ?? "new"}`}><Input id={`cn-${c?.id ?? "new"}`} name="name" defaultValue={c?.name} required maxLength={120} /></Field>
      <Field label="Categoría" htmlFor={`cc-${c?.id ?? "new"}`}><Select id={`cc-${c?.id ?? "new"}`} name="category" defaultValue={c?.category ?? "other"}>{opts(CATEGORY_LABELS)}</Select></Field>
      <Field label="Unidad" htmlFor={`cu-${c?.id ?? "new"}`}><Select id={`cu-${c?.id ?? "new"}`} name="unit" defaultValue={c?.unit ?? "unit"}>{opts(UNIT_LABELS)}</Select></Field>
      <Field label="Se asocia a" htmlFor={`ca-${c?.id ?? "new"}`}><Select id={`ca-${c?.id ?? "new"}`} name="attachTo" defaultValue={c?.attachTo ?? "barrel"}>{opts(ATTACH_LABELS)}</Select></Field>
      <Field label="Frecuencia" htmlFor={`cf-${c?.id ?? "new"}`} hint="Define la protección contra cobros duplicados"><Select id={`cf-${c?.id ?? "new"}`} name="billingFrequency" defaultValue={c?.billingFrequency ?? "on_demand"}>{opts(FREQ_LABELS)}</Select></Field>
      <Field label="Momento de cobro" htmlFor={`ct-${c?.id ?? "new"}`}><Select id={`ct-${c?.id ?? "new"}`} name="billingTrigger" defaultValue={c?.billingTrigger ?? "manual"}>{opts(TRIGGER_LABELS)}</Select></Field>
      <Field label="Origen de la cantidad" htmlFor={`cq-${c?.id ?? "new"}`}><Select id={`cq-${c?.id ?? "new"}`} name="quantitySource" defaultValue={c?.quantitySource ?? "fixed"}>{opts(QSOURCE_LABELS)}</Select></Field>
      <Field label="Cantidad por defecto" htmlFor={`cd-${c?.id ?? "new"}`}><Input id={`cd-${c?.id ?? "new"}`} name="defaultQuantity" inputMode="decimal" defaultValue={c?.defaultQuantityMilli != null ? milliToDecimal(c.defaultQuantityMilli).replace(".", ",") : ""} /></Field>
      <Field label="Orden" htmlFor={`co-${c?.id ?? "new"}`}><Input id={`co-${c?.id ?? "new"}`} name="sortOrder" type="number" defaultValue={c?.sortOrder ?? 0} /></Field>
      <Field label="Tipo de barrica (opcional)" htmlFor={`cb-${c?.id ?? "new"}`}><Input id={`cb-${c?.id ?? "new"}`} name="barrelType" defaultValue={c?.barrelType ?? ""} /></Field>
      <Field label="Tipo de producción (opcional)" htmlFor={`cp-${c?.id ?? "new"}`}><Input id={`cp-${c?.id ?? "new"}`} name="productionType" defaultValue={c?.productionType ?? ""} /></Field>
      <div className="flex flex-col gap-2 justify-end text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="customerVisible" defaultChecked={c?.customerVisible ?? true} /> Visible para el cliente</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Activo</label>
      </div>
      <div className="sm:col-span-3"><Field label="Descripción (la ve el cliente)" htmlFor={`cs-${c?.id ?? "new"}`}><Input id={`cs-${c?.id ?? "new"}`} name="description" defaultValue={c?.description ?? ""} maxLength={500} /></Field></div>
      <div className="sm:col-span-3"><Field label="Notas internas (nunca se muestran al cliente)" htmlFor={`ci-${c?.id ?? "new"}`}><Textarea id={`ci-${c?.id ?? "new"}`} name="internalNotes" rows={2} defaultValue={c?.internalNotes ?? ""} /></Field></div>
      {!c && (
        <>
          <Field label="Precio inicial (opcional)" htmlFor="cn-price"><Input id="cn-price" name="price" inputMode="decimal" placeholder="0,00" /></Field>
          <Field label="Moneda" htmlFor="cn-cur"><Select id="cn-cur" name="currency" defaultValue="USD">{CUR.map((x) => <option key={x}>{x}</option>)}</Select></Field>
          <Field label="Vigente desde" htmlFor="cn-eff"><Input id="cn-eff" name="effectiveFrom" type="date" defaultValue={today} /></Field>
        </>
      )}
      <div className="sm:col-span-3 flex items-center gap-3">
        <Button type="submit" disabled={pending}>{c ? "Guardar concepto" : "Crear concepto"}</Button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function EditConcept({ concept, today }: { concept: CatalogConcept; today: string }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="flex flex-col gap-2">
      <ConceptForm concept={concept} today={today} onDone={() => setOpen(false)} />
      <button type="button" className="self-start text-xs underline" onClick={() => setOpen(false)}>Cerrar</button>
    </div>
  ) : (
    <button type="button" className="text-xs underline text-ink-soft" onClick={() => setOpen(true)}>Editar concepto</button>
  );
}

export function PriceForm({ conceptId, currency, today }: { conceptId: string; currency: string; today: string }) {
  const [state, action, pending] = useActionState(addPriceAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="conceptId" value={conceptId} />
      <Field label="Nuevo precio" htmlFor={`pp-${conceptId}`}><Input id={`pp-${conceptId}`} name="price" inputMode="decimal" required className="!w-28" /></Field>
      <Field label="Moneda" htmlFor={`pc-${conceptId}`}><Select id={`pc-${conceptId}`} name="currency" defaultValue={currency} className="!w-24">{CUR.map((x) => <option key={x}>{x}</option>)}</Select></Field>
      <Field label="Vigente desde" htmlFor={`pe-${conceptId}`}><Input id={`pe-${conceptId}`} name="effectiveFrom" type="date" defaultValue={today} required /></Field>
      <Field label="Nota" htmlFor={`pn-${conceptId}`}><Input id={`pn-${conceptId}`} name="note" className="!w-48" /></Field>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>Agregar versión</Button>
      <Feedback state={state} />
    </form>
  );
}

export function AgreementForm({ conceptId, currency, owners, barrels }: { conceptId: string; currency: string; owners: { id: string; name: string }[]; barrels: { id: string; number: string; productions: { id: string; label: string }[] }[] }) {
  const [state, action, pending] = useActionState(setAgreementAction, {});
  const [scope, setScope] = useState<"owner" | "barrel" | "production">("owner");
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="conceptId" value={conceptId} />
      <Field label="Precio acordado para" htmlFor={`as-${conceptId}`}>
        <Select id={`as-${conceptId}`} name="scope" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)} className="!w-36"><option value="owner">Un cliente</option><option value="barrel">Una barrica</option><option value="production">Un vino</option></Select>
      </Field>
      {scope === "owner" && <Field label="Cliente" htmlFor={`ao-${conceptId}`}><Select id={`ao-${conceptId}`} name="target_owner" required className="!w-48"><option value="">Elegí…</option>{owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>}
      {scope === "barrel" && <Field label="Barrica" htmlFor={`ab-${conceptId}`}><Select id={`ab-${conceptId}`} name="target_barrel" required className="!w-40"><option value="">Elegí…</option>{barrels.map((b) => <option key={b.id} value={b.id}>{b.number}</option>)}</Select></Field>}
      {scope === "production" && <Field label="Vino" htmlFor={`ap-${conceptId}`}><Select id={`ap-${conceptId}`} name="target_production" required className="!w-56"><option value="">Elegí…</option>{barrels.flatMap((b) => b.productions.map((p) => <option key={p.id} value={p.id}>{b.number} · {p.label}</option>))}</Select></Field>}
      <Field label="Precio" htmlFor={`aq-${conceptId}`}><Input id={`aq-${conceptId}`} name="price" inputMode="decimal" required className="!w-28" /></Field>
      <Field label="Moneda" htmlFor={`ac-${conceptId}`}><Select id={`ac-${conceptId}`} name="currency" defaultValue={currency} className="!w-24">{CUR.map((x) => <option key={x}>{x}</option>)}</Select></Field>
      <Field label="Nota interna" htmlFor={`an-${conceptId}`}><Input id={`an-${conceptId}`} name="note" className="!w-48" /></Field>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>Guardar acuerdo</Button>
      <Feedback state={state} />
    </form>
  );
}

export function InstructionsForm({ value }: { value: string }) {
  const [state, action, pending] = useActionState(setInstructionsAction, {});
  return (
    <form action={action} className="flex flex-col gap-2 max-w-2xl">
      <Field label="Instrucciones de pago" htmlFor="pi-v" hint="Se incluyen en las solicitudes de pago y en el panel del cliente. Ej.: CBU / alias, titular, a quién avisar."><Textarea id="pi-v" name="value" rows={5} defaultValue={value} maxLength={2000} /></Field>
      <div className="flex items-center gap-3"><Button type="submit" size="sm" disabled={pending}>Guardar</Button><Feedback state={state} /></div>
    </form>
  );
}

export function PaymentMethodForm({ method }: { method?: { id: string; name: string; active: boolean; sortOrder: number } }) {
  const [state, action, pending] = useActionState(savePaymentMethodAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      {method && <input type="hidden" name="id" value={method.id} />}
      <Field label={method ? "Medio" : "Nuevo medio de pago"} htmlFor={`pm-${method?.id ?? "new"}`}><Input id={`pm-${method?.id ?? "new"}`} name="name" defaultValue={method?.name} required className="!w-56" /></Field>
      <Field label="Orden" htmlFor={`po-${method?.id ?? "new"}`}><Input id={`po-${method?.id ?? "new"}`} name="sortOrder" type="number" defaultValue={method?.sortOrder ?? 0} className="!w-20" /></Field>
      <Field label="Estado" htmlFor={`pa-${method?.id ?? "new"}`}><Select id={`pa-${method?.id ?? "new"}`} name="active" defaultValue={method && !method.active ? "off" : "on"} className="!w-28"><option value="on">Activo</option><option value="off">Inactivo</option></Select></Field>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>{method ? "Guardar" : "Agregar"}</Button>
      <Feedback state={state} />
    </form>
  );
}
