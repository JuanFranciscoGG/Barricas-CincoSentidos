import Link from "next/link";
import { formatMoney } from "@/lib/finance/format";
import { PRICE_SOURCE_LABELS, type PriceSource } from "@/lib/finance/rules";
import { PAYMENT_SOURCE_LABELS, type ObligationRow, type PaymentRow, type RequestRow } from "@/lib/finance/queries";
import { AdjustForm, CancelChargeButton, CancelRequestButton, ConfirmScheduledButton, DueDateButton, RejectPaymentButton, ReverseAllocationButton, ReversePaymentButton } from "./Actions";
import { Date_, PaymentBadge, RequestBadge, StateBadge, td, th } from "./ui";

type Perms = Set<string>;

function qty(q: string) {
  const v = Number(q);
  return Number.isInteger(v) ? String(v) : v.toLocaleString("es-AR", { maximumFractionDigits: 3 });
}

export function ObligationTable({ rows, perms, showOwner = false, showContext = true }: { rows: ObligationRow[]; perms: Perms; showOwner?: boolean; showContext?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line">
            {showOwner && <th className={th}>Cliente</th>}
            <th className={th}>Concepto</th>
            {showContext && <th className={th}>Barrica / vino</th>}
            <th className={th}>Detalle</th>
            <th className={`${th} text-right`}>Importe</th>
            <th className={`${th} text-right`}>Pagado</th>
            <th className={`${th} text-right`}>Saldo</th>
            <th className={th}>Vence</th>
            <th className={th}>Estado</th>
            <th className={th}>Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((o) => {
            const cancelled = o.state === "cancelled";
            return (
              <tr key={o.id} className={cancelled ? "opacity-60" : "hover:bg-surface-2"}>
                {showOwner && <td className={td}><Link href={`/dashboard/finanzas/cuentas/${o.ownerId}`} className="hover:text-brass-strong">{o.ownerName}</Link></td>}
                <td className={td}>
                  <span className={cancelled ? "line-through" : ""}>{o.label}</span>
                  {o.kind === "opening_balance" && <span className="ml-1 text-[0.6rem] uppercase tracking-[0.12em] text-brass-strong">saldo inicial</span>}
                  {o.installmentCount > 1 && <div className="text-xs text-ink-faint">Cuota {o.installmentNo} de {o.installmentCount}</div>}
                  {o.sharePercent && Number(o.sharePercent) < 100 && <div className="text-xs text-ink-faint">Parte: {Number(o.sharePercent).toLocaleString("es-AR")} %</div>}
                  {o.cancelReason && <div className="text-xs text-ink-faint">Anulado: {o.cancelReason}</div>}
                </td>
                {showContext && <td className={`${td} text-ink-soft`}>{[o.barrelNumber, o.productionLabel ?? o.periodLabel].filter(Boolean).join(" · ") || "—"}</td>}
                <td className={`${td} text-xs text-ink-soft`}>
                  {qty(o.quantity)} × {formatMoney(o.unitPriceMinor, o.currency)}
                  <div className="text-ink-faint">{PRICE_SOURCE_LABELS[o.priceSource as PriceSource] ?? o.priceSource}{o.priceVersion ? ` · v${o.priceVersion}` : ""}</div>
                  {o.discountMinor > 0 && <div className="text-ink-faint">Descuento {formatMoney(o.discountMinor, o.currency)}</div>}
                  {o.adjustmentsMinor !== 0 && <div className="text-ink-faint">Ajustes {formatMoney(o.adjustmentsMinor, o.currency)}</div>}
                </td>
                <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{formatMoney(o.final, o.currency)}</td>
                <td className={`${td} text-right tabular-nums whitespace-nowrap text-ink-soft`}>{formatMoney(o.paid, o.currency)}</td>
                <td className={`${td} text-right tabular-nums whitespace-nowrap font-medium`}>{formatMoney(o.outstanding, o.currency)}</td>
                <td className={td}><Date_ d={o.dueDate} empty="Sin fecha" /></td>
                <td className={td}><StateBadge state={o.state} /></td>
                <td className={`${td} min-w-[150px]`}>
                  {!cancelled && (
                    <div className="flex flex-col items-start gap-1.5">
                      {o.state === "scheduled" && perms.has("charge") && <ConfirmScheduledButton obligationId={o.id} dueDate={o.dueDate} />}
                      {perms.has("charge") && <DueDateButton obligationId={o.id} dueDate={o.dueDate} />}
                      {perms.has("charge") && <AdjustForm obligationId={o.id} currency={o.currency} />}
                      {perms.has("cancel") && o.paid === 0 && <CancelChargeButton chargeId={o.chargeId} label={o.label} />}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function PaymentTable({ rows, perms, showOwner = false }: { rows: PaymentRow[]; perms: Perms; showOwner?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line">
            <th className={th}>Fecha</th>
            {showOwner && <th className={th}>Cliente</th>}
            <th className={`${th} text-right`}>Importe</th>
            <th className={th}>Medio / referencia</th>
            <th className={th}>Imputado a</th>
            <th className={`${th} text-right`}>Sin imputar</th>
            <th className={th}>Estado</th>
            <th className={th}>Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((p) => (
            <tr key={p.id} className={p.status === "rejected" || p.status === "reversed" || p.status === "duplicate" ? "opacity-60" : "hover:bg-surface-2"}>
              <td className={td}><Date_ d={p.date} /><div className="text-xs text-ink-faint">{PAYMENT_SOURCE_LABELS[p.source] ?? p.source}</div></td>
              {showOwner && <td className={td}><Link href={`/dashboard/finanzas/cuentas/${p.ownerId}`} className="hover:text-brass-strong">{p.ownerName}</Link></td>}
              <td className={`${td} text-right tabular-nums whitespace-nowrap`}>
                {p.kind === "refund" ? <span className="text-sev-high">− {formatMoney(p.amountMinor, p.currency)}</span> : formatMoney(p.amountMinor, p.currency)}
                {p.kind === "refund" && <div className="text-xs text-ink-faint">Devolución</div>}
              </td>
              <td className={`${td} text-xs text-ink-soft`}>
                {[p.methodLabel, p.reference].filter(Boolean).join(" · ") || "—"}
                {p.proofUrl && <div><a href={p.proofUrl} target="_blank" rel="noreferrer" className="text-brass-strong underline">Ver comprobante</a></div>}
                {p.customerNote && <div className="italic">«{p.customerNote}»</div>}
                {p.infoRequested && <div className="text-sev-med">Info pedida: {p.infoRequested}</div>}
                {p.rejectReason && <div>Rechazo: {p.rejectReason}</div>}
                {p.reversalReason && <div>Reversión: {p.reversalReason}</div>}
              </td>
              <td className={`${td} text-xs`}>
                {p.allocations.length === 0 && <span className="text-ink-faint">—</span>}
                {p.allocations.map((a) => (
                  <div key={a.id} className={`mb-1 ${a.reversed ? "line-through text-ink-faint" : ""}`}>
                    {a.label}{a.barrelNumber ? ` · ${a.barrelNumber}` : ""}: {formatMoney(a.amountMinor, a.obligationCurrency)}
                    {a.fxRate && <span className="text-ink-faint"> ({formatMoney(a.paymentAmountMinor, p.currency)} × {a.fxRate} · {a.fxDate} · {a.fxSource})</span>}
                    {!a.reversed && p.status === "confirmed" && perms.has("reverse") && <span className="ml-2"><ReverseAllocationButton allocationId={a.id} /></span>}
                  </div>
                ))}
              </td>
              <td className={`${td} text-right tabular-nums whitespace-nowrap text-brass-strong`}>{p.unallocatedMinor > 0 ? formatMoney(p.unallocatedMinor, p.currency) : "—"}</td>
              <td className={td}><PaymentBadge status={p.status} /></td>
              <td className={`${td} min-w-[140px]`}>
                <div className="flex flex-col items-start gap-1.5">
                  {p.status === "pending" && perms.has("payment.confirm") && (
                    <>
                      <Link href={`/dashboard/finanzas/pagos/${p.id}`} className="text-xs text-brass-strong underline underline-offset-4">Revisar y confirmar</Link>
                      <RejectPaymentButton paymentId={p.id} />
                    </>
                  )}
                  {p.status === "confirmed" && p.unallocatedMinor > 0 && perms.has("payment.confirm") && <Link href={`/dashboard/finanzas/pagos/${p.id}`} className="text-xs text-brass-strong underline underline-offset-4">Imputar saldo</Link>}
                  {p.status === "confirmed" && perms.has("reverse") && <ReversePaymentButton paymentId={p.id} />}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RequestTable({ rows, perms, showOwner = false }: { rows: RequestRow[]; perms: Perms; showOwner?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line">
            <th className={th}>Creada</th>
            {showOwner && <th className={th}>Cliente</th>}
            <th className={th}>Conceptos</th>
            <th className={`${th} text-right`}>Solicitado</th>
            <th className={`${th} text-right`}>Pendiente hoy</th>
            <th className={th}>Plazo</th>
            <th className={th}>Estado</th>
            <th className={th}>Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-surface-2">
              <td className={td}><Date_ d={r.createdAt.slice(0, 10)} /></td>
              {showOwner && <td className={td}><Link href={`/dashboard/finanzas/cuentas/${r.ownerId}`} className="hover:text-brass-strong">{r.ownerName}</Link></td>}
              <td className={`${td} text-xs`}>{r.items.map((i) => <div key={i.obligationId}>{i.label}{i.detail ? ` · ${i.detail}` : ""}</div>)}</td>
              <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{formatMoney(r.amountMinor, r.currency)}</td>
              <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{formatMoney(r.pendingMinor, r.currency)}</td>
              <td className={td}><Date_ d={r.deadline} empty="Sin plazo" /></td>
              <td className={td}><RequestBadge state={r.state} />{r.shareChannel && <div className="text-xs text-ink-faint mt-1">Compartida ({r.shareChannel === "whatsapp" ? "WhatsApp" : r.shareChannel === "email_link" ? "email" : "copiada"}) — sin confirmación de entrega</div>}</td>
              <td className={`${td} min-w-[120px]`}>
                <div className="flex flex-col items-start gap-1.5">
                  <Link href={`/dashboard/finanzas/solicitudes/${r.id}`} className="text-xs text-brass-strong underline underline-offset-4">Ver y compartir</Link>
                  {r.status !== "cancelled" && perms.has("request") && <CancelRequestButton id={r.id} />}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
