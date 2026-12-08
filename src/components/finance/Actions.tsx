"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addAdjustmentAction,
  addNoteAction,
  cancelChargeAction,
  cancelRequestAction,
  confirmScheduledAction,
  endAgreementAction,
  rejectPaymentAction,
  refundAction,
  requestPaymentInfoAction,
  reverseAllocationAction,
  reversePaymentAction,
  setDueDateAction,
  type FinState,
} from "@/lib/actions/finance";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";

export function Feedback({ state }: { state: FinState }) {
  if (state.error) return <p role="alert" className="text-sm text-sev-high bg-sev-high-bg px-3 py-2">{state.error}</p>;
  if (state.notice) return <p role="status" className="text-sm text-sev-low bg-sev-low-bg px-3 py-2">{state.notice}</p>;
  return null;
}

export const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().replace(/-/g, "") : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}xxxxxxxx`);

/** A small text button that asks for a reason (or confirmation) and runs an action. */
function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<FinState>({});
  const go = (fn: () => Promise<FinState>) =>
    start(async () => {
      const r = await fn();
      setMsg(r);
      if (r.ok) router.refresh();
    });
  return { pending, msg, go };
}

function LinkButton({ children, onClick, danger, disabled }: { children: React.ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={`text-xs underline underline-offset-4 disabled:opacity-50 ${danger ? "text-sev-high hover:text-sev-high" : "text-brass-strong hover:text-ink"}`}>
      {children}
    </button>
  );
}

function Msg({ msg }: { msg: FinState }) {
  if (!msg.error && !msg.notice) return null;
  return <span role={msg.error ? "alert" : "status"} className={`block text-xs mt-1 ${msg.error ? "text-sev-high" : "text-sev-low"}`}>{msg.error ?? msg.notice}</span>;
}

export function CancelChargeButton({ chargeId, label }: { chargeId: string; label: string }) {
  const { pending, msg, go } = useRun();
  return (
    <span>
      <LinkButton danger disabled={pending} onClick={() => {
        const reason = prompt(`Anular «${label}» (todas sus cuotas y partes). Queda visible en el historial y deja de sumar al saldo.\n\nMotivo:`);
        if (reason?.trim()) go(() => cancelChargeAction(chargeId, reason));
      }}>Anular cargo</LinkButton>
      <Msg msg={msg} />
    </span>
  );
}

export function ConfirmScheduledButton({ obligationId, dueDate }: { obligationId: string; dueDate: string | null }) {
  const { pending, msg, go } = useRun();
  return (
    <span>
      <LinkButton disabled={pending} onClick={() => {
        const d = prompt("Confirmar este concepto estimado: desde ahora el cliente lo debe.\n\nVencimiento (AAAA-MM-DD, vacío = sin fecha):", dueDate ?? "");
        if (d === null) return;
        go(() => confirmScheduledAction([obligationId], d.trim() || null));
      }}>Confirmar</LinkButton>
      <Msg msg={msg} />
    </span>
  );
}

export function DueDateButton({ obligationId, dueDate }: { obligationId: string; dueDate: string | null }) {
  const { pending, msg, go } = useRun();
  return (
    <span>
      <LinkButton disabled={pending} onClick={() => {
        const d = prompt("Nuevo vencimiento (AAAA-MM-DD, vacío = sin fecha):", dueDate ?? "");
        if (d === null) return;
        const reason = prompt("Motivo del cambio:");
        if (reason?.trim()) go(() => setDueDateAction(obligationId, d.trim() || null, reason));
      }}>Vencimiento</LinkButton>
      <Msg msg={msg} />
    </span>
  );
}

export function AdjustForm({ obligationId, currency }: { obligationId: string; currency: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (p: FinState, fd: FormData) => {
    const r = await addAdjustmentAction(p, fd);
    if (r.ok) router.refresh();
    return r;
  }, {});
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-brass-strong underline underline-offset-4">Descuento / ajuste</summary>
      <form action={action} className="mt-2 grid gap-2 p-3 border border-line bg-surface-2 min-w-[240px]">
        <input type="hidden" name="obligationId" value={obligationId} />
        <Select name="kind" defaultValue="discount" aria-label="Tipo">
          <option value="discount">Descuento (resta)</option>
          <option value="surcharge">Recargo (suma)</option>
          <option value="correction">Corrección</option>
        </Select>
        <div className="flex gap-2">
          <Select name="sign" defaultValue="-" aria-label="Signo de la corrección" className="!w-16"><option value="-">−</option><option value="+">+</option></Select>
          <Input name="amount" placeholder={`Importe en ${currency}`} inputMode="decimal" required />
        </div>
        <Input name="reason" placeholder="Motivo (obligatorio)" required />
        <Button size="sm" disabled={pending}>{pending ? "Guardando…" : "Registrar ajuste"}</Button>
        <Feedback state={state} />
      </form>
    </details>
  );
}

export function ReversePaymentButton({ paymentId }: { paymentId: string }) {
  const { pending, msg, go } = useRun();
  return (
    <span>
      <LinkButton danger disabled={pending} onClick={() => {
        const reason = prompt("Revertir este pago (por ejemplo, una transferencia rechazada). Se deshacen sus imputaciones y los conceptos vuelven a tener saldo.\n\nMotivo:");
        if (reason?.trim()) go(() => reversePaymentAction(paymentId, reason));
      }}>Revertir pago</LinkButton>
      <Msg msg={msg} />
    </span>
  );
}

export function ReverseAllocationButton({ allocationId }: { allocationId: string }) {
  const { pending, msg, go } = useRun();
  return (
    <span>
      <LinkButton danger disabled={pending} onClick={() => {
        const reason = prompt("Desimputar: el importe vuelve a quedar disponible en el pago (saldo a favor del cliente).\n\nMotivo:");
        if (reason?.trim()) go(() => reverseAllocationAction(allocationId, reason));
      }}>Desimputar</LinkButton>
      <Msg msg={msg} />
    </span>
  );
}

export function RejectPaymentButton({ paymentId }: { paymentId: string }) {
  const { pending, msg, go } = useRun();
  return (
    <span className="flex flex-wrap gap-3">
      <LinkButton danger disabled={pending} onClick={() => {
        const reason = prompt("Rechazar este pago informado. No afecta el saldo.\n\nMotivo:");
        if (reason?.trim()) go(() => rejectPaymentAction(paymentId, reason));
      }}>Rechazar</LinkButton>
      <LinkButton disabled={pending} onClick={() => {
        const note = prompt("¿Qué información falta? (queda anotado; contactá al cliente por el medio habitual)");
        if (note?.trim()) go(() => requestPaymentInfoAction(paymentId, note));
      }}>Pedir más información</LinkButton>
      <Msg msg={msg} />
    </span>
  );
}

export function CancelRequestButton({ id }: { id: string }) {
  const { pending, msg, go } = useRun();
  return (
    <span>
      <LinkButton danger disabled={pending} onClick={() => {
        if (confirm("¿Anular la solicitud? La deuda del cliente no cambia.")) go(() => cancelRequestAction(id));
      }}>Anular</LinkButton>
      <Msg msg={msg} />
    </span>
  );
}

export function EndAgreementButton({ id }: { id: string }) {
  const { pending, msg, go } = useRun();
  return (
    <span>
      <LinkButton danger disabled={pending} onClick={() => confirm("¿Finalizar este precio acordado? Los cargos ya generados no cambian.") && go(() => endAgreementAction(id))}>Finalizar</LinkButton>
      <Msg msg={msg} />
    </span>
  );
}

export function NoteForm({ ownerId }: { ownerId: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(async (p: FinState, fd: FormData) => {
    const r = await addNoteAction(p, fd);
    if (r.ok) router.refresh();
    return r;
  }, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="ownerId" value={ownerId} />
      <Textarea name="body" rows={2} placeholder="Nota interna (nunca la ve el cliente)" required />
      <div><Button size="sm" variant="secondary" disabled={pending}>{pending ? "Guardando…" : "Agregar nota"}</Button></div>
      <Feedback state={state} />
    </form>
  );
}

export function RefundForm({ ownerId, credits, methods, today }: { ownerId: string; credits: { currency: string; amount: number }[]; methods: { id: string; name: string }[]; today: string }) {
  const router = useRouter();
  const [key] = useState(newKey);
  const [state, action, pending] = useActionState(async (p: FinState, fd: FormData) => {
    const r = await refundAction(p, fd);
    if (r.ok) router.refresh();
    return r;
  }, {});
  if (!credits.length) return null;
  return (
    <details>
      <summary className="cursor-pointer text-xs text-brass-strong underline underline-offset-4">Registrar devolución de saldo a favor</summary>
      <form action={action} className="mt-2 grid gap-2 sm:grid-cols-2">
        <input type="hidden" name="ownerId" value={ownerId} />
        <input type="hidden" name="key" value={key} />
        <Field label="Moneda" htmlFor="rf-cur"><Select id="rf-cur" name="currency">{credits.map((c) => <option key={c.currency}>{c.currency}</option>)}</Select></Field>
        <Field label="Importe" htmlFor="rf-amt"><Input id="rf-amt" name="amount" inputMode="decimal" required /></Field>
        <Field label="Fecha" htmlFor="rf-date"><Input id="rf-date" name="date" type="date" defaultValue={today} max={today} required /></Field>
        <Field label="Medio" htmlFor="rf-m"><Select id="rf-m" name="methodId"><option value="">—</option>{methods.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Referencia" htmlFor="rf-ref"><Input id="rf-ref" name="reference" /></Field>
        <Field label="Motivo" htmlFor="rf-r"><Input id="rf-r" name="reason" required /></Field>
        <div className="sm:col-span-2"><Button size="sm" variant="secondary" disabled={pending}>{pending ? "Guardando…" : "Registrar devolución"}</Button></div>
        <div className="sm:col-span-2"><Feedback state={state} /></div>
      </form>
    </details>
  );
}
