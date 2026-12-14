"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { setAutoTemplatesAction, type FinState } from "@/lib/actions/finance";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Field";
import { Feedback } from "./Actions";

const SLOTS = [
  { key: "1", name: "slot1", label: "1.er vino (barrica nueva)" },
  { key: "2", name: "slot2", label: "2.º y 3.er vino" },
  { key: "4", name: "slot4", label: "4.º vino" },
] as const;

/** Which template is applied on its own when a barrel is created or a new wine starts in it. */
export function AutoTemplatesForm({ templates, current, editable }: { templates: { id: string; name: string }[]; current: Record<"1" | "2" | "4", string | null>; editable: boolean }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (p: FinState, fd: FormData) => {
    const r = await setAutoTemplatesAction(p, fd);
    if (r.ok) router.refresh();
    return r;
  }, {});
  return (
    <form action={action} className="border border-line p-4 flex flex-col gap-3">
      <div>
        <p className="font-medium">Cargos automáticos</p>
        <p className="text-sm text-ink-soft">
          Al crear una barrica (con su cliente) o iniciar un vino nuevo en ella, se aplica sola la plantilla del año que corresponda, con los
          precios especiales del cliente o los generales. Lo que vence más adelante (mantenimiento, embotellado) queda como estimado, con su fecha.
        </p>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        {SLOTS.map((s) => (
          <Field key={s.key} label={s.label} htmlFor={`auto-${s.key}`}>
            <Select id={`auto-${s.key}`} name={s.name} defaultValue={current[s.key] ?? ""} disabled={!editable}>
              <option value="">Ninguna (cargar a mano)</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
          </Field>
        ))}
      </div>
      <p className="text-xs text-ink-faint">Del 5.º vino en adelante no se aplica ninguna: se carga a mano.</p>
      {editable && <div><Button size="sm" variant="secondary" disabled={pending}>{pending ? "Guardando…" : "Guardar"}</Button></div>}
      <Feedback state={state} />
    </form>
  );
}
