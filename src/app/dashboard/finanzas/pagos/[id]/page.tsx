import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFinance } from "@/lib/finance/guard";
import { loadEntryContext, loadPayments, PAYMENT_SOURCE_LABELS } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { formatMoney } from "@/lib/finance/format";
import { Card } from "@/components/ui/Card";
import { PaymentForm } from "@/components/finance/PaymentForm";
import { AlreadyRegisteredForm, RejectPaymentButton } from "@/components/finance/Actions";
import { PaymentTable } from "@/components/finance/Tables";
import { PaymentBadge, SectionTitle } from "@/components/finance/ui";

export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireFinance("view");
  const { id } = await params;
  const [p] = await loadPayments({ id });
  if (!p) notFound();
  const [ctx, ownerPayments] = await Promise.all([
    loadEntryContext(),
    p.status === "pending" && p.source === "customer_report" ? loadPayments({ ownerId: p.ownerId, status: "confirmed", kind: "payment" }) : Promise.resolve([]),
  ]);
  // Same currency first: the usual match for a payment the customer reported twice.
  const candidates = [...ownerPayments]
    .sort((a, b) => Number(b.currency === p.currency) - Number(a.currency === p.currency))
    .map((x) => ({ id: x.id, label: [new Date(`${x.date}T12:00:00Z`).toLocaleDateString("es-AR", { timeZone: "UTC" }), formatMoney(x.amountMinor, x.currency), x.methodLabel, x.reference].filter(Boolean).join(" · ") }));
  const matchedId = p.status === "duplicate" ? /\(ID ([^)]+)\)/.exec(p.notes ?? "")?.[1] : undefined;
  const methodId = ctx.methods.find((m) => m.name === p.methodLabel)?.id ?? null;
  const perms = s.perms as Set<string>;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href={`/dashboard/finanzas/cuentas/${p.ownerId}`} className="text-sm text-ink-faint hover:text-brass-strong">← Cuenta de {p.ownerName}</Link>
        <h2 className="text-xl font-medium mt-1 flex items-center gap-3">Pago de {formatMoney(p.amountMinor, p.currency)} <PaymentBadge status={p.status} /></h2>
        <p className="text-sm text-ink-soft">{PAYMENT_SOURCE_LABELS[p.source]}{p.barrelNumber ? ` · desde la barrica ${p.barrelNumber}` : ""}{p.registeredByName && p.registeredByName !== PAYMENT_SOURCE_LABELS[p.source] ? ` · ${p.registeredByName}` : ""}</p>
      </div>
      <Card className="p-0"><PaymentTable rows={[p]} perms={new Set([...perms].filter((x) => x !== "payment.confirm"))} /></Card>

      {p.status === "pending" && perms.has("payment.confirm") && (
        <section className="flex flex-col gap-3">
          <SectionTitle>Verificar y confirmar</SectionTitle>
          <p className="text-sm text-ink-soft max-w-3xl">
            Confirmá solo después de verificar que el dinero se recibió. Si el importe recibido no coincide con el informado, corregilo antes de confirmar. Un comprobante adjunto no es una confirmación.
          </p>
          <PaymentForm ctx={ctx} today={todayInArgentina()} mode="confirm" canConfirm payment={{ id: p.id, ownerId: p.ownerId, amountMinor: p.amountMinor, availableMinor: p.amountMinor, currency: p.currency, date: p.date, methodId, reference: p.reference }} />
          {p.source === "customer_report" && (
            <div className="mt-2 border-t border-line pt-4 flex flex-col gap-2">
              <SectionTitle>¿Ya lo habías registrado?</SectionTitle>
              <p className="text-sm text-ink-soft max-w-3xl">
                Si este pago ya lo cargaste a mano, vinculalo con ese pago: el aviso queda confirmado como «Ya registrado», no se imputa nada otra vez y el cliente no lo ve como rechazado.
              </p>
              <AlreadyRegisteredForm paymentId={p.id} candidates={candidates} />
            </div>
          )}
          <div className="mt-2 border-t border-line pt-4">
            <RejectPaymentButton paymentId={p.id} />
          </div>
        </section>
      )}

      {p.status === "duplicate" && (
        <p className="text-sm text-ink-soft">
          Este aviso del cliente ya estaba registrado.{" "}
          {matchedId && <Link href={`/dashboard/finanzas/pagos/${matchedId}`} className="text-brass-strong underline underline-offset-4">Ver el pago registrado</Link>}
        </p>
      )}

      {p.status === "confirmed" && p.kind === "payment" && p.unallocatedMinor > 0 && perms.has("payment.confirm") && (
        <section className="flex flex-col gap-3">
          <SectionTitle>Imputar saldo a favor ({formatMoney(p.unallocatedMinor, p.currency)})</SectionTitle>
          <PaymentForm ctx={ctx} today={todayInArgentina()} mode="allocate" canConfirm payment={{ id: p.id, ownerId: p.ownerId, amountMinor: p.amountMinor, availableMinor: p.unallocatedMinor, currency: p.currency, date: p.date, methodId, reference: p.reference }} />
        </section>
      )}
    </div>
  );
}
