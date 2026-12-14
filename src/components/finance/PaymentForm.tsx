"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { SearchSelect } from "./SearchSelect";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { allocatePaymentAction, confirmPaymentAction, openObligationsAction, registerPaymentAction, type FinState, type OpenObligationDTO } from "@/lib/actions/finance";
import type { EntryContext } from "@/lib/finance/queries";
import { formatDate, formatMoney } from "@/lib/finance/format";
import { convertMinor, minorToDecimal, parseMoney, parseRate } from "@/lib/finance/money";
import { OBLIGATION_STATE_LABELS, suggestAllocation } from "@/lib/finance/rules";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Feedback, newKey } from "./Actions";

const CURRENCIES = ["USD", "ARS", "EUR"];

type Row = { amount: string; rate: string; fxDate: string; fxSource: string };

export interface ExistingPayment {
  id: string;
  ownerId: string;
  amountMinor: number;
  availableMinor: number;
  currency: string;
  date: string;
  methodId: string | null;
  reference: string | null;
}

export function PaymentForm({
  ctx,
  today,
  initialOwnerId,
  mode = "register",
  canConfirm,
  payment,
}: {
  ctx: Pick<EntryContext, "owners" | "methods">;
  today: string;
  initialOwnerId?: string;
  mode?: "register" | "opening" | "confirm" | "allocate";
  canConfirm: boolean;
  payment?: ExistingPayment;
}) {
  const router = useRouter();
  const existing = mode === "confirm" || mode === "allocate";
  const [key, setKey] = useState(newKey);
  const [ownerId, setOwnerId] = useState(payment?.ownerId ?? initialOwnerId ?? "");
  const [open, setOpen] = useState<OpenObligationDTO[] | null>(null);
  const [amount, setAmount] = useState(payment ? minorToDecimal(mode === "allocate" ? payment.availableMinor : payment.amountMinor).replace(".", ",") : "");
  const [currency, setCurrency] = useState(payment?.currency ?? "USD");
  const [date, setDate] = useState(payment?.date ?? today);
  const [methodId, setMethodId] = useState(payment?.methodId ?? ctx.methods[0]?.id ?? "");
  const [reference, setReference] = useState(payment?.reference ?? "");
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [touched, setTouched] = useState(false);
  const [creditOk, setCreditOk] = useState(false);
  const [state, setState] = useState<FinState>({});
  const [pending, start] = useTransition();

  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!ownerId) return;
    let alive = true;
    openObligationsAction(ownerId).then((r) => alive && setOpen(r));
    return () => {
      alive = false;
    };
  }, [ownerId, reload]);
  const resetAllocation = () => {
    setOpen(null);
    setRows({});
    setTouched(false);
  };

  const amountMinor = parseMoney(amount);
  const allocating = canConfirm; // a payment registered by someone who cannot confirm waits, unapplied

  // Suggested allocation (oldest first, same currency) until the user edits a row.
  const suggested = useMemo<Record<string, Row>>(() => {
    if (!open || amountMinor === null) return {};
    const s = suggestAllocation(amountMinor, currency, open.map((o) => ({ id: o.id, currency: o.currency, outstanding: o.outstanding, dueDate: o.dueDate, createdAt: o.createdAt, state: o.state })));
    return Object.fromEntries(s.map((a) => [a.obligationId, { amount: minorToDecimal(a.amountMinor).replace(".", ","), rate: "", fxDate: date, fxSource: "" }]));
  }, [open, amountMinor, currency]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = touched ? rows : suggested;

  const computed = useMemo(() => {
    const out: { obligationId: string; paymentAmountMinor: number; converted: number | null; error?: string; fx?: { rate: string; date: string; source: string } }[] = [];
    for (const o of open ?? []) {
      const r = view[o.id];
      if (!r || !r.amount.trim()) continue;
      const pm = parseMoney(r.amount);
      if (pm === null || pm === 0) {
        out.push({ obligationId: o.id, paymentAmountMinor: 0, converted: null, error: "Importe inválido" });
        continue;
      }
      if (o.currency === currency) {
        out.push({ obligationId: o.id, paymentAmountMinor: pm, converted: pm, error: pm > o.outstanding ? "Supera el saldo" : undefined });
      } else {
        const rate = parseRate(r.rate);
        if (!rate || !r.fxDate || !r.fxSource.trim()) {
          out.push({ obligationId: o.id, paymentAmountMinor: pm, converted: null, error: "Falta tipo de cambio, fecha y fuente" });
          continue;
        }
        const conv = convertMinor(pm, rate);
        out.push({ obligationId: o.id, paymentAmountMinor: pm, converted: conv, fx: { rate, date: r.fxDate, source: r.fxSource.trim() }, error: conv > o.outstanding ? "Supera el saldo" : undefined });
      }
    }
    return out;
  }, [view, open, currency]);

  const used = computed.reduce((s, c) => s + c.paymentAmountMinor, 0);
  const available = mode === "allocate" ? (payment?.availableMinor ?? 0) : (amountMinor ?? 0);
  const leftover = available - used;
  const rowErrors = computed.some((c) => c.error);
  const overAllocated = used > available;
  const needsCreditOk = allocating && leftover > 0 && mode !== "allocate";
  const canSubmit = Boolean(ownerId) && amountMinor !== null && amountMinor > 0 && !rowErrors && !overAllocated && (!needsCreditOk || creditOk) && (mode !== "allocate" || used > 0);

  const setRow = (id: string, patch: Partial<Row>) => {
    const base = touched ? rows : suggested;
    setTouched(true);
    setRows({ ...base, [id]: { ...(base[id] ?? { amount: "", rate: "", fxDate: date, fxSource: "" }), ...patch } });
  };

  function submit() {
    if (!canSubmit || amountMinor === null) return;
    const allocations = allocating ? computed.filter((c) => c.paymentAmountMinor > 0).map((c) => ({ obligationId: c.obligationId, paymentAmountMinor: c.paymentAmountMinor, fx: c.fx ?? null })) : [];
    start(async () => {
      let res: FinState;
      if (mode === "confirm" && payment) res = await confirmPaymentAction(payment.id, allocations, { amountMinor, date, methodId: methodId || null, reference });
      else if (mode === "allocate" && payment) res = await allocatePaymentAction(payment.id, allocations);
      else res = await registerPaymentAction({ ownerId, date, amountMinor, currency, methodId: methodId || null, reference, notes, allocations, idempotencyKey: key, opening: mode === "opening" });
      setState(res);
      if (res.ok) {
        resetAllocation();
        // A confirmed payment leaves this form (the page re-renders as confirmed): reloading the open
        // concepts here first briefly showed a stale form with new suggested amounts.
        if (mode !== "confirm") setReload((n) => n + 1);
        if (existing) router.refresh();
        else {
          setKey(newKey());
          setAmount("");
          setReference("");
          setNotes("");
          setCreditOk(false);
          setTouched(false);
        }
      }
    });
  }

  const ownerName = ctx.owners.find((o) => o.id === ownerId)?.name;

  return (
    <div className="grid lg:grid-cols-[360px_1fr] gap-6 items-start">
      <div className="flex flex-col gap-3">
        <Field label="1 · Cliente" htmlFor="pf-owner">
          <SearchSelect id="pf-owner" value={ownerId} onChange={(id) => { if (id !== ownerId) { setOwnerId(id); resetAllocation(); } }} disabled={existing} placeholder="Escribí el nombre, la barrica o el email…" options={ctx.owners.map((o) => ({ id: o.id, label: o.name, hint: o.hint }))} />
        </Field>
        <div className="grid grid-cols-[1fr_96px] gap-2">
          <Field label={mode === "allocate" ? "Disponible para imputar" : "2 · Importe recibido"} htmlFor="pf-amount">
            <Input id="pf-amount" value={amount} onChange={(e) => { setAmount(e.target.value); setTouched(false); }} inputMode="decimal" disabled={mode === "allocate"} required />
          </Field>
          <Field label="3 · Moneda" htmlFor="pf-cur">
            <Select id="pf-cur" value={currency} onChange={(e) => { setCurrency(e.target.value); setTouched(false); }} disabled={existing}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select>
          </Field>
        </div>
        {mode !== "allocate" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Fecha del pago" htmlFor="pf-date"><Input id="pf-date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
              <Field label="Medio" htmlFor="pf-method">
                <Select id="pf-method" value={methodId} onChange={(e) => setMethodId(e.target.value)}>
                  <option value="">—</option>
                  {ctx.methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Referencia / comprobante" htmlFor="pf-ref"><Input id="pf-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Nº de transferencia, recibo…" /></Field>
            {!existing && <Field label="Nota interna" htmlFor="pf-notes"><Textarea id="pf-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>}
          </>
        )}
        {mode === "opening" && <p className="text-xs text-ink-faint">Pago histórico: queda marcado como «histórico (saldo inicial)».</p>}
        {!canConfirm && <p className="text-xs text-sev-med bg-sev-med-bg px-3 py-2">Tu rol registra el pago como <strong>a confirmar</strong>: no cuenta como cobrado hasta que un Administrador lo confirme y lo impute.</p>}
      </div>

      <div className="flex flex-col gap-3">
        <div className="text-[0.65rem] uppercase tracking-[0.16em] text-ink-faint">4 · Imputación a conceptos con saldo {ownerName ? `de ${ownerName}` : ""}</div>
        {!ownerId && <p className="text-sm text-ink-faint">Elegí un cliente para ver sus conceptos pendientes.</p>}
        {ownerId && open === null && <p className="text-sm text-ink-faint">Cargando…</p>}
        {open && open.length === 0 && <p className="text-sm text-ink-faint">Este cliente no tiene conceptos confirmados con saldo. {allocating ? "El pago quedará completo como saldo a favor." : ""}</p>}
        {open && open.length > 0 && (
          <div className="overflow-x-auto border border-line">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-left text-[0.62rem] uppercase tracking-[0.14em] text-ink-faint">
                <th className="px-3 py-2">Concepto</th><th className="px-3 py-2">Vence</th><th className="px-3 py-2 text-right">Saldo</th>{allocating && <th className="px-3 py-2">Imputar ({currency})</th>}
              </tr></thead>
              <tbody className="divide-y divide-line">
                {open.map((o) => {
                  const c = computed.find((x) => x.obligationId === o.id);
                  const cross = o.currency !== currency;
                  return (
                    <tr key={o.id} className="align-top">
                      <td className="px-3 py-2">{o.label}{o.installmentCount > 1 ? ` · cuota ${o.installmentNo}/${o.installmentCount}` : ""}<div className="text-xs text-ink-faint">{[o.barrelNumber, o.productionLabel ?? o.periodLabel].filter(Boolean).join(" · ")}</div></td>
                      <td className="px-3 py-2 text-xs whitespace-nowrap">{formatDate(o.dueDate, "short") ?? "Sin fecha"}<div className={o.state === "overdue" ? "text-sev-high" : "text-ink-faint"}>{OBLIGATION_STATE_LABELS[o.state]}</div></td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{formatMoney(o.outstanding, o.currency)}</td>
                      {allocating && (
                        <td className="px-3 py-2 min-w-[180px]">
                          <Input value={view[o.id]?.amount ?? ""} onChange={(e) => setRow(o.id, { amount: e.target.value })} inputMode="decimal" placeholder="0" aria-label={`Imputar a ${o.label}`} />
                          {cross && view[o.id]?.amount && (
                            <div className="mt-1 grid gap-1 text-xs">
                              <span className="text-ink-faint">Concepto en {o.currency}: 1 {currency} = ? {o.currency}</span>
                              <Input value={view[o.id]?.rate ?? ""} onChange={(e) => setRow(o.id, { rate: e.target.value })} placeholder="Tipo de cambio" inputMode="decimal" />
                              <Input type="date" value={view[o.id]?.fxDate ?? date} onChange={(e) => setRow(o.id, { fxDate: e.target.value })} aria-label="Fecha del tipo de cambio" />
                              <Input value={view[o.id]?.fxSource ?? ""} onChange={(e) => setRow(o.id, { fxSource: e.target.value })} placeholder="Fuente o justificación (ej.: BNA vendedor)" />
                              {c?.converted !== null && c?.converted !== undefined && <span>= {formatMoney(c.converted, o.currency)}</span>}
                            </div>
                          )}
                          {c?.error && <div className="text-xs text-sev-high mt-1">{c.error}</div>}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {allocating && open && (
          <div className="text-sm flex flex-wrap gap-x-6 gap-y-1">
            <span>Imputado: <strong className="tabular-nums">{formatMoney(used, currency)}</strong></span>
            <span className={overAllocated ? "text-sev-high" : ""}>Sin imputar: <strong className="tabular-nums">{formatMoney(Math.max(0, leftover), currency)}</strong>{overAllocated && " — la imputación supera el pago"}</span>
            {touched && <button type="button" className="text-xs text-brass-strong underline" onClick={() => setTouched(false)}>Volver a la sugerencia</button>}
          </div>
        )}
        {needsCreditOk && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={creditOk} onChange={(e) => setCreditOk(e.target.checked)} className="mt-1" />
            <span>Registrar {formatMoney(leftover, currency)} como <strong>saldo a favor</strong> del cliente (se puede imputar o devolver después).</span>
          </label>
        )}
        <div className="flex items-center gap-3">
          <Button onClick={submit} disabled={pending || !canSubmit}>
            {pending ? "Guardando…" : mode === "confirm" ? "Confirmar pago" : mode === "allocate" ? "Imputar" : canConfirm ? "6 · Guardar pago" : "Registrar (a confirmar)"}
          </Button>
          {state.ok && ownerId && !existing && <Link href={`/dashboard/finanzas/cuentas/${ownerId}`} className="text-xs text-brass-strong underline">Ver la cuenta</Link>}
        </div>
        <Feedback state={state} />
      </div>
    </div>
  );
}
