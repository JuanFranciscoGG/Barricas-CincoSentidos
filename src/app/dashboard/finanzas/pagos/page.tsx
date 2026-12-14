import { requireFinance } from "@/lib/finance/guard";
import { loadPayments } from "@/lib/finance/queries";
import { isIsoDate } from "@/lib/finance/money";
import { Card } from "@/components/ui/Card";
import { PaymentTable } from "@/components/finance/Tables";
import { Empty, Money, QuickLink, SectionTitle } from "@/components/finance/ui";
import type { Prisma } from "@/generated/prisma/client";

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireFinance("view");
  const sp = await searchParams;
  const where: Prisma.FinPaymentWhereInput = {};
  if (sp.estado) where.status = sp.estado;
  if (sp.moneda) where.currency = sp.moneda;
  if (isIsoDate(sp.desde) || isIsoDate(sp.hasta)) where.date = { ...(isIsoDate(sp.desde) ? { gte: new Date(`${sp.desde}T00:00:00Z`) } : {}), ...(isIsoDate(sp.hasta) ? { lte: new Date(`${sp.hasta}T00:00:00Z`) } : {}) };
  const [pending, rows] = await Promise.all([loadPayments({ status: "pending" }), loadPayments(where)]);
  const confirmed = rows.filter((r) => r.status === "confirmed");
  const totals = new Map<string, number>();
  for (const r of confirmed) totals.set(r.currency, (totals.get(r.currency) ?? 0) + (r.kind === "refund" ? -r.amountMinor : r.amountMinor));
  const perms = s.perms as Set<string>;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap gap-2">{perms.has("payment.register") && <QuickLink href="/dashboard/finanzas/pagos/nuevo" primary>Registrar pago</QuickLink>}</div>
      <section className="flex flex-col gap-3">
        <SectionTitle>Pagos a confirmar ({pending.length})</SectionTitle>
        {pending.length === 0 ? <Empty>No hay pagos esperando verificación.</Empty> : <Card className="p-0"><PaymentTable rows={pending} perms={perms} showOwner /></Card>}
      </section>
      <section className="flex flex-col gap-3">
        <SectionTitle>Todos los cobros</SectionTitle>
        <form className="flex flex-wrap items-end gap-2 text-sm">
          <select name="estado" defaultValue={sp.estado ?? ""} className="border border-line-strong bg-surface-2 px-2 py-2">
            <option value="">Todos los estados</option><option value="confirmed">Confirmados</option><option value="pending">A confirmar</option><option value="duplicate">Ya registrados</option><option value="rejected">Rechazados</option><option value="reversed">Revertidos</option>
          </select>
          <select name="moneda" defaultValue={sp.moneda ?? ""} className="border border-line-strong bg-surface-2 px-2 py-2"><option value="">Todas las monedas</option><option>USD</option><option>ARS</option><option>EUR</option></select>
          <input type="date" name="desde" defaultValue={sp.desde ?? ""} aria-label="Cobrado desde" className="border border-line-strong bg-surface-2 px-2 py-1.5" />
          <input type="date" name="hasta" defaultValue={sp.hasta ?? ""} aria-label="Cobrado hasta" className="border border-line-strong bg-surface-2 px-2 py-1.5" />
          <button className="border border-ink/40 px-3 py-2 text-[0.7rem] uppercase tracking-[0.14em] hover:border-ink">Filtrar</button>
          <span className="text-xs text-ink-soft">Cobrado neto (confirmados): <Money items={[...totals].map(([currency, amount]) => ({ currency, amount }))} /></span>
        </form>
        {rows.length === 0 ? <Empty>Sin cobros para estos filtros.</Empty> : <Card className="p-0"><PaymentTable rows={rows} perms={perms} showOwner /></Card>}
      </section>
    </div>
  );
}
