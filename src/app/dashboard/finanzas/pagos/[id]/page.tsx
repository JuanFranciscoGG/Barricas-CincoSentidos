import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFinance } from "@/lib/finance/guard";
import { loadEntryContext, loadPayments, PAYMENT_SOURCE_LABELS } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { formatMoney } from "@/lib/finance/format";
import { Card } from "@/components/ui/Card";
import { PaymentForm } from "@/components/finance/PaymentForm";
import { RejectPaymentButton } from "@/components/finance/Actions";
import { PaymentTable } from "@/components/finance/Tables";
import { PaymentBadge, SectionTitle } from "@/components/finance/ui";

export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireFinance("view");
  const { id } = await params;
  const [p] = await loadPayments({ id });
  if (!p) notFound();
  const ctx = await loadEntryContext();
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
          <RejectPaymentButton paymentId={p.id} />
        </section>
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
