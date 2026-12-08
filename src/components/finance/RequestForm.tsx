"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { SearchSelect } from "./SearchSelect";
import { useRouter } from "next/navigation";
import { createRequestAction, issueRequestAction, openObligationsAction, type FinState, type OpenObligationDTO } from "@/lib/actions/finance";
import { formatDate, formatMoney } from "@/lib/finance/format";
import { minorToDecimal, parseMoney } from "@/lib/finance/money";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Feedback } from "./Actions";
import { requestText } from "@/lib/finance/request-text";

export function RequestForm({ owners, initialOwnerId, defaultInstructions }: { owners: { id: string; name: string }[]; initialOwnerId?: string; defaultInstructions: string }) {
  const router = useRouter();
  const [ownerId, setOwnerId] = useState(initialOwnerId ?? "");
  const [open, setOpen] = useState<OpenObligationDTO[] | null>(null);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [deadline, setDeadline] = useState("");
  const [instructions, setInstructions] = useState(defaultInstructions);
  const [message, setMessage] = useState("");
  const [state, setState] = useState<FinState>({});
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!ownerId) return;
    let alive = true;
    openObligationsAction(ownerId).then((r) => alive && setOpen(r));
    return () => {
      alive = false;
    };
  }, [ownerId]);

  const items = useMemo(() => (open ?? []).filter((o) => picked[o.id] !== undefined).map((o) => ({ o, amount: parseMoney(picked[o.id]) })), [open, picked]);
  const currencies = new Set(items.map((i) => i.o.currency));
  const invalid = items.some((i) => i.amount === null || i.amount <= 0 || i.amount > i.o.outstanding);
  const total = items.reduce((s, i) => s + (i.amount ?? 0), 0);
  const currency = [...currencies][0] ?? "USD";
  const ownerName = owners.find((o) => o.id === ownerId)?.name ?? "";
  const canSave = ownerId && items.length > 0 && currencies.size === 1 && !invalid;

  function save(issue: boolean) {
    if (!canSave) return;
    start(async () => {
      const res = await createRequestAction({ ownerId, items: items.map((i) => ({ obligationId: i.o.id, amountMinor: i.amount! })), deadline: deadline || null, instructions, message, issue });
      setState(res);
      if (res.ok && res.ids?.[0]) router.push(`/dashboard/finanzas/solicitudes/${res.ids[0]}`);
    });
  }

  return (
    <div className="grid lg:grid-cols-[1fr_380px] gap-6 items-start">
      <div className="flex flex-col gap-4">
        <Field label="Cliente" htmlFor="rq-owner">
          <SearchSelect id="rq-owner" value={ownerId} onChange={(id) => { if (id !== ownerId) { setOwnerId(id); setOpen(null); setPicked({}); } }} options={owners.map((o) => ({ id: o.id, label: o.name }))} />
        </Field>
        {open && open.length === 0 && <p className="text-sm text-ink-faint">Este cliente no tiene conceptos confirmados con saldo.</p>}
        {open && open.length > 0 && (
          <ul className="border border-line divide-y divide-line">
            {open.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <input type="checkbox" checked={picked[o.id] !== undefined} aria-label={`Incluir ${o.label}`} onChange={(e) => setPicked((p) => { const n = { ...p }; if (e.target.checked) n[o.id] = minorToDecimal(o.outstanding).replace(".", ","); else delete n[o.id]; return n; })} />
                <span className="flex-1 min-w-[200px]">{o.label}{o.installmentCount > 1 ? ` · cuota ${o.installmentNo}/${o.installmentCount}` : ""}<span className="block text-xs text-ink-faint">{[o.barrelNumber, o.productionLabel ?? o.periodLabel, o.dueDate ? `vence ${formatDate(o.dueDate, "short")}` : null].filter(Boolean).join(" · ")}</span></span>
                <span className="tabular-nums text-ink-soft">{formatMoney(o.outstanding, o.currency)}</span>
                {picked[o.id] !== undefined && <Input value={picked[o.id]} onChange={(e) => setPicked((p) => ({ ...p, [o.id]: e.target.value }))} inputMode="decimal" className="!w-32" aria-label="Importe a solicitar" />}
              </li>
            ))}
          </ul>
        )}
        {currencies.size > 1 && <p className="text-sm text-sev-high">Una solicitud es en una sola moneda: elegí conceptos de la misma moneda.</p>}
        {invalid && <p className="text-sm text-sev-high">Revisá los importes: no pueden superar el saldo de cada concepto.</p>}
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Plazo" htmlFor="rq-dl"><Input id="rq-dl" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></Field>
        </div>
        <Field label="Mensaje personal (opcional)" htmlFor="rq-msg"><Textarea id="rq-msg" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
        <Field label="Instrucciones de pago" htmlFor="rq-ins" hint="Por defecto, las configuradas en Precios → Instrucciones de pago"><Textarea id="rq-ins" rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} /></Field>
      </div>
      <aside className="lg:sticky lg:top-4 border border-line border-t-2 border-t-ink bg-surface p-4 flex flex-col gap-3">
        <div className="text-[0.62rem] uppercase tracking-[0.16em] text-ink-faint">Vista previa del mensaje</div>
        <pre className="whitespace-pre-wrap text-sm font-[inherit] bg-surface-2 p-3 max-h-[420px] overflow-y-auto">
          {canSave ? requestText({ ownerName, items: items.map((i) => ({ label: i.o.label, detail: [i.o.barrelNumber, i.o.productionLabel ?? i.o.periodLabel].filter(Boolean).join(" · "), amountMinor: i.amount! })), currency, totalMinor: total, deadline: deadline || null, instructions, message }) : "Elegí cliente y conceptos."}
        </pre>
        <p className="text-xs text-ink-faint">La solicitud no crea deuda nueva ni la modifica: solo pide el pago de conceptos que ya existen.</p>
        <div className="flex gap-2">
          <Button onClick={() => save(true)} disabled={pending || !canSave}>Emitir</Button>
          <Button variant="secondary" onClick={() => save(false)} disabled={pending || !canSave}>Guardar borrador</Button>
        </div>
        <Feedback state={state} />
      </aside>
    </div>
  );
}

/** Share buttons. Opening a channel is recorded as "shared", never as "delivered". */
export function ShareRequest({ id, text, phone, email, draft }: { id: string; text: string; phone: string | null; email: string | null; draft: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const mark = async (channel: "copy" | "whatsapp" | "email_link" | null) => {
    const r = await issueRequestAction(id, channel);
    setMsg(r.error ?? (channel === "copy" ? "Texto copiado. Pegalo en el medio que uses con el cliente." : channel ? "Se abrió el medio elegido. La app no puede confirmar la entrega." : r.notice ?? ""));
    router.refresh();
  };
  const digits = phone?.replace(/\D/g, "") ?? "";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {draft && <Button size="sm" onClick={() => mark(null)}>Emitir</Button>}
        <Button size="sm" variant="secondary" onClick={async () => { await navigator.clipboard.writeText(text); await mark("copy"); }}>Copiar texto</Button>
        {digits && <a className="inline-flex items-center px-3 py-1.5 text-[0.7rem] uppercase tracking-[0.14em] border border-ink/40 hover:border-ink" href={`https://wa.me/${digits}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => mark("whatsapp")}>Abrir WhatsApp</a>}
        {email && <a className="inline-flex items-center px-3 py-1.5 text-[0.7rem] uppercase tracking-[0.14em] border border-ink/40 hover:border-ink" href={`mailto:${email}?subject=${encodeURIComponent("Bodega Cinco Sentidos — solicitud de pago")}&body=${encodeURIComponent(text)}`} onClick={() => mark("email_link")}>Abrir email</a>}
      </div>
      {msg && <p role="status" className="text-xs text-ink-soft">{msg}</p>}
    </div>
  );
}
