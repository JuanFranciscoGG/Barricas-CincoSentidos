"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import type { EditState } from "@/lib/actions/project-edit";
import { submitWith } from "@/components/project/ProjectEditForms";

type Action = (prev: EditState, fd: FormData) => Promise<EditState>;

/**
 * "Iniciar nueva producción": only the new wine's own data. The barrel, its
 * customer, owners, PIN and NFC/QR link are reused as they are.
 */
export function NewProductionForm({
  action,
  currentProjectId,
  currentLabel,
  needsAgingEnd,
  today,
  regions,
  varieties,
}: {
  action: Action;
  currentProjectId: string;
  currentLabel: string;
  /** The current wine has no aging end date yet: ask for it (it becomes a previous wine). */
  needsAgingEnd: boolean;
  today: string;
  regions: { key: string; title: string; locationLine: string | null }[];
  varieties: { key: string; title: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, {} as EditState);
  const fe = (k: string) => (state.fieldErrors?.[k] ? <span className="text-xs text-sev-high">{state.fieldErrors[k]}</span> : null);

  return (
    <form onSubmit={submitWith(formAction)} className="flex flex-col gap-5">
      <input type="hidden" name="expectedCurrentId" value={currentProjectId} />

      {needsAgingEnd && (
        <Field label={`Fin de crianza de ${currentLabel}`} htmlFor="np-previousAgingEndDate" hint="El vino actual pasa al historial con esta fecha. Su información no se modifica.">
          <Input id="np-previousAgingEndDate" name="previousAgingEndDate" type="date" defaultValue={today} required />
          {fe("previousAgingEndDate")}
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre del vino" htmlFor="np-name">
          <Input id="np-name" name="name" required maxLength={120} />
          {fe("name")}
        </Field>
        <Field label="Variedad" htmlFor="np-variety">
          <Input id="np-variety" name="variety" required maxLength={80} placeholder="Malbec" />
          {fe("variety")}
        </Field>
        <Field label="Añada" htmlFor="np-vintage">
          <Input id="np-vintage" name="vintage" inputMode="numeric" placeholder="2026" />
          {fe("vintage")}
        </Field>
        <Field label="Inicio de crianza" htmlFor="np-startDate" hint="El contador del nuevo vino arranca en esta fecha.">
          <Input id="np-startDate" name="startDate" type="date" defaultValue={today} required />
          {fe("startDate")}
        </Field>
        <Field label="Viñedo (opcional)" htmlFor="np-vineyard">
          <Input id="np-vineyard" name="vineyard" maxLength={120} />
          {fe("vineyard")}
        </Field>
        <Field label="Volumen inicial (L, opcional)" htmlFor="np-volumeLiters">
          <Input id="np-volumeLiters" name="volumeLiters" inputMode="decimal" />
          {fe("volumeLiters")}
        </Field>
        <Field label="Alcohol (% vol., opcional)" htmlFor="np-alcohol">
          <Input id="np-alcohol" name="alcohol" inputMode="decimal" />
          {fe("alcohol")}
        </Field>
        <Field label="Crianza estimada (meses, opcional)" htmlFor="np-estimatedAgingMonths">
          <Input id="np-estimatedAgingMonths" name="estimatedAgingMonths" inputMode="numeric" />
          {fe("estimatedAgingMonths")}
        </Field>
        <Field label="Región (opcional)" htmlFor="np-originKnowledgeKey" hint="Solo las regiones guardadas en Conocimiento.">
          <Select id="np-originKnowledgeKey" name="originKnowledgeKey" defaultValue="">
            <option value="">Sin región por ahora</option>
            {regions.map((r) => (
              <option key={r.key} value={r.key}>
                {r.locationLine ? `${r.title} — ${r.locationLine}` : r.title}
              </option>
            ))}
          </Select>
          {fe("originKnowledgeKey")}
        </Field>
        <Field label="Ficha de variedad (opcional)" htmlFor="np-varietyKnowledgeKey">
          <Select id="np-varietyKnowledgeKey" name="varietyKnowledgeKey" defaultValue="">
            <option value="">Sin ficha</option>
            {varieties.map((r) => (
              <option key={r.key} value={r.key}>
                {r.title}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <label className="flex items-start gap-3 text-sm text-ink-soft bg-surface-2 px-4 py-3">
        <input type="checkbox" name="confirm" required className="accent-brass mt-0.5" />
        <span>
          Confirmo que {currentLabel} deja de ser el vino actual de esta barrica. Toda su información (datos, operaciones,
          análisis, fotos, embotellado y notas) se conserva y el cliente la verá en «Mis vinos de la barrica». La tarjeta NFC y el
          enlace público no cambian.
        </span>
      </label>
      {fe("confirm")}

      {state.error && (
        <p role="alert" className="text-sm text-sev-high bg-sev-high-bg px-3 py-2">
          {state.error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Iniciando…" : "Iniciar nueva producción"}
        </Button>
      </div>
    </form>
  );
}
