import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { loadEntryContext, loadObligations } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { formatMoney } from "@/lib/finance/format";
import { ChargeForm } from "@/components/finance/ChargeForm";
import { PaymentForm } from "@/components/finance/PaymentForm";
import { SectionTitle } from "@/components/finance/ui";

export default async function OpeningBalancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireFinance("charge");
  const sp = await searchParams;
  const today = todayInArgentina();
  const ctx = await loadEntryContext();
  const ownerId = sp.owner && ctx.owners.some((o) => o.id === sp.owner) ? sp.owner : "";
  const existing = ownerId ? (await loadObligations({ ownerId, charge: { kind: "opening_balance" } })).filter((o) => o.state !== "cancelled") : [];
  const ownerName = ownerId ? (await prisma.owner.findUnique({ where: { id: ownerId }, select: { name: true } }))?.name : null;

  return (
    <div className="flex flex-col gap-6">
      <SectionTitle>Situación inicial de clientes existentes</SectionTitle>
      <div className="text-sm text-ink-soft max-w-3xl flex flex-col gap-2">
        <p>Cargá la situación de cada cliente <strong>una sola vez</strong>, eligiendo uno de estos dos caminos para no contar dos veces la misma deuda:</p>
        <ol className="list-decimal pl-5 flex flex-col gap-1">
          <li><strong>Saldo neto:</strong> un «saldo inicial» por lo que el cliente debe hoy (por barrica y moneda). No se cargan los pagos anteriores.</li>
          <li><strong>Detalle histórico:</strong> cada concepto ya cobrado (con su precio de catálogo como ayuda) y, abajo, los pagos históricos imputados a esos conceptos. Lo que quede sin imputar es lo que se debe.</li>
        </ol>
        <p>Nada se genera automáticamente para las barricas existentes: todo lo confirma Dirección o Comercial desde acá. Los saldos iniciales quedan identificados en el historial.</p>
      </div>

      <form className="flex items-end gap-2 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-[0.62rem] uppercase tracking-[0.14em] text-ink-faint">Cliente</span>
          <select name="owner" defaultValue={ownerId} className="border border-line-strong bg-surface-2 px-2 py-2 min-w-[240px]">
            <option value="">Elegí un cliente…</option>
            {ctx.owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <button className="border border-ink/40 px-3 py-2 text-[0.7rem] uppercase tracking-[0.14em] hover:border-ink">Elegir</button>
        {ownerId && <Link href={`/dashboard/finanzas/cuentas/${ownerId}`} className="text-xs text-brass-strong underline ml-2">Ver cuenta de {ownerName}</Link>}
      </form>

      {existing.length > 0 && (
        <div role="note" className="border border-sev-med bg-sev-med-bg px-4 py-3 text-sm">
          <strong>Atención:</strong> este cliente ya tiene {existing.length} saldo(s) inicial(es):{" "}
          {existing.map((e) => `${e.label}${e.barrelNumber ? ` (${e.barrelNumber})` : ""} ${formatMoney(e.final, e.currency)}`).join(" · ")}.
          Si cargás otro, revisá que no sea la misma deuda.
        </div>
      )}

      {ownerId && (
        <>
          <section className="flex flex-col gap-3">
            <SectionTitle>1 · Saldo inicial o concepto histórico</SectionTitle>
            <ChargeForm ctx={ctx} today={today} initial={{ ownerId }} mode="opening" />
          </section>
          {s.perms.has("payment.register") && (
            <section className="flex flex-col gap-3">
              <SectionTitle>2 · Pagos históricos (solo si usás el detalle histórico)</SectionTitle>
              <PaymentForm ctx={ctx} today={today} initialOwnerId={ownerId} mode="opening" canConfirm={s.perms.has("payment.confirm")} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
