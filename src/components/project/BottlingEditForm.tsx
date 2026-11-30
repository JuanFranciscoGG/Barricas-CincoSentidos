"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import type { BottlingEditState } from "@/lib/actions/bottling";
import { submitWith } from "@/components/project/ProjectEditForms";

type Action = (prev: BottlingEditState, fd: FormData) => Promise<BottlingEditState>;

/** Correct the wine's bottling: date, bottles (and whether that number is an estimate), liters. */
export function BottlingEditForm({
  action,
  values,
}: {
  action: Action;
  values: { bottlingDate: string; bottleCount: string; litersObtained: string; bottleCountEstimated: boolean };
}) {
  const [state, formAction, pending] = useActionState(action, {} as BottlingEditState);
  return (
    <form onSubmit={submitWith(formAction)} className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-3">
        <Field label="Fecha" htmlFor="be-date">
          <Input id="be-date" name="bottlingDate" type="date" defaultValue={values.bottlingDate} required />
        </Field>
        <Field label="Botellas" htmlFor="be-count">
          <Input id="be-count" name="bottleCount" type="number" min={0} step={1} defaultValue={values.bottleCount} />
        </Field>
        <Field label="Litros" htmlFor="be-liters">
          <Input id="be-liters" name="litersObtained" inputMode="decimal" defaultValue={values.litersObtained} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink-soft">
        <input type="checkbox" name="bottleCountEstimated" defaultChecked={values.bottleCountEstimated} className="accent-brass" />
        La cantidad de botellas es estimada (el cliente la ve como «estimadas»)
      </label>
      {state.error && <p role="alert" className="text-sm text-sev-high bg-sev-high-bg px-3 py-2">{state.error}</p>}
      {state.notice && <p role="status" className="text-sm text-sev-low bg-sev-low-bg px-3 py-2">{state.notice}</p>}
      <div>
        <Button type="submit" variant="secondary" size="sm" disabled={pending}>
          {pending ? "Guardando…" : "Guardar embotellado"}
        </Button>
      </div>
    </form>
  );
}
