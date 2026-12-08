"use client";

import { useState, useTransition } from "react";
import { setResponsibilitiesAction, type FinState } from "@/lib/actions/finance";
import { parsePercent } from "@/lib/finance/money";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Feedback } from "./Actions";

/** Default financial responsibility of a shared barrel. Never assumes equal parts. */
export function ResponsibilityEditor({ barrelId, owners, current }: { barrelId: string; owners: { id: string; name: string }[]; current: Record<string, string> }) {
  const [vals, setVals] = useState<Record<string, string>>(current);
  const [state, setState] = useState<FinState>({});
  const [pending, start] = useTransition();
  const parsed = owners.map((o) => (vals[o.id]?.trim() ? parsePercent(vals[o.id]) : 0));
  const sum = parsed.reduce<number>((a, p) => a + (p ?? 0), 0);
  const valid = parsed.every((p) => p !== null) && (sum === 10000 || sum === 0);
  return (
    <div className="flex flex-col gap-2">
      {owners.map((o) => (
        <label key={o.id} className="flex items-center gap-3 text-sm">
          <span className="flex-1">{o.name}</span>
          <Input value={vals[o.id] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [o.id]: e.target.value }))} inputMode="decimal" className="!w-24 !py-1" aria-label={`Porcentaje de ${o.name}`} /> %
        </label>
      ))}
      <div className="flex items-center gap-3">
        <Button size="sm" variant="secondary" disabled={pending || !valid} onClick={() => start(async () => setState(await setResponsibilitiesAction(barrelId, owners.filter((o) => vals[o.id]?.trim() && parsePercent(vals[o.id])).map((o) => ({ ownerId: o.id, percent: vals[o.id] })))))}>Guardar reparto</Button>
        {!valid && <span className="text-xs text-sev-high">Debe sumar 100 % (o quedar vacío).</span>}
        <Feedback state={state} />
      </div>
    </div>
  );
}
