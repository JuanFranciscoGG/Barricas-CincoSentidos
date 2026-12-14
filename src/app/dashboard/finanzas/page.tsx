import Link from "next/link";
import { requireFinance } from "@/lib/finance/guard";
import { loadDashboard, loadPayments } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { isIsoDate } from "@/lib/finance/money";
import { formatMoney } from "@/lib/finance/format";
import { Card } from "@/components/ui/Card";
import { Date_, Empty, Kpi, Money, QuickLink, SectionTitle, StateBadge, pick, td, th } from "@/components/finance/ui";

export default async function FinanceDashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireFinance("view");
  const sp = await searchParams;
  const today = todayInArgentina();
  const from = isIsoDate(sp.desde) ? sp.desde : `${today.slice(0, 4)}-01-01`;
  const to = isIsoDate(sp.hasta) ? sp.hasta : today;
  const [d, reported] = await Promise.all([
    loadDashboard({ from, to }, today),
    // Payments customers reported from their barrel page, waiting for staff to verify and allocate.
    loadPayments({ status: "pending", source: "customer_report" }),
  ]);
  const has = (p: string) => s.perms.has(p as never);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap gap-2">
        {has("charge") && <QuickLink href="/dashboard/finanzas/cargos/nuevo" primary>Generar cargo</QuickLink>}
        {has("payment.register") && <QuickLink href="/dashboard/finanzas/pagos/nuevo" primary>Registrar pago</QuickLink>}
      </div>

      <section className="flex flex-col gap-3">
        <SectionTitle>Situación al {new Date(`${today}T12:00:00Z`).toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</SectionTitle>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label="Por cobrar (confirmado)" href="/dashboard/finanzas/movimientos?estado=abiertos"><Money items={pick(d.receivable, "outstanding")} empty="Sin saldos" /></Kpi>
          <Kpi label="Vencido" tone={d.receivable.some((t) => t.overdue > 0) ? "alert" : undefined} href="/dashboard/finanzas/movimientos?estado=overdue"><Money items={pick(d.receivable, "overdue")} empty="Nada vencido" /></Kpi>
          <Kpi label="Vence en 30 días" href="/dashboard/finanzas/proyeccion"><Money items={d.upcoming30} empty="—" /></Kpi>
          <Kpi label="Estimado a futuro" hint="Programado: todavía no se debe"><Money items={pick(d.receivable, "scheduled")} empty="—" /></Kpi>
          <Kpi label="Cobrado (histórico)" hint="Pagos confirmados menos devoluciones"><Money items={d.collectedAll} empty="—" /></Kpi>
          <Kpi label="Cobrado en el período"><Money items={d.collectedPeriod} empty="—" /></Kpi>
          <Kpi label="Clientes con saldo" href="/dashboard/finanzas/cuentas?estado=outstanding" hint={`${d.ownersOverdue} con vencidos`}>{d.ownersWithBalance}</Kpi>
          <Kpi label="Pagos a confirmar" href="/dashboard/finanzas/pagos?estado=pending" tone={d.pendingPayments ? "alert" : undefined} hint={`${d.activeRequests} solicitudes abiertas`}>{d.pendingPayments}</Kpi>
        </div>
        <form className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1">
            <span className="text-[0.62rem] uppercase tracking-[0.14em] text-ink-faint font-[family-name:var(--font-archivo)]">Período desde</span>
            <input type="date" name="desde" defaultValue={from} className="border border-line-strong bg-surface-2 px-2 py-1.5" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[0.62rem] uppercase tracking-[0.14em] text-ink-faint font-[family-name:var(--font-archivo)]">Hasta</span>
            <input type="date" name="hasta" defaultValue={to} className="border border-line-strong bg-surface-2 px-2 py-1.5" />
          </label>
          <button className="border border-ink/40 px-3 py-1.5 text-[0.7rem] uppercase tracking-[0.14em] hover:border-ink">Aplicar</button>
          <span className="text-xs text-ink-faint">Cada moneda se muestra por separado: no se suman ni se convierten.</span>
        </form>
      </section>

      {reported.length > 0 && (
        <section className="flex flex-col gap-3">
          <SectionTitle action={<Link href="/dashboard/finanzas/pagos?estado=pending" className="text-xs text-brass-strong hover:underline">Ver todos los pagos a confirmar</Link>}>
            Pagos avisados por clientes ({reported.length})
          </SectionTitle>
          <Card className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line"><th className={th}>Fecha</th><th className={th}>Cliente</th><th className={th}>Barrica</th><th className={`${th} text-right`}>Importe</th><th className={th}>Detalle</th><th className={th}></th></tr></thead>
              <tbody className="divide-y divide-line">
                {reported.map((p) => (
                  <tr key={p.id} className="hover:bg-surface-2 align-top">
                    <td className={td}><Date_ d={p.date} /></td>
                    <td className={td}><Link href={`/dashboard/finanzas/cuentas/${p.ownerId}`} className="hover:text-brass-strong">{p.ownerName}</Link></td>
                    <td className={`${td} text-ink-soft`}>{p.barrelNumber ?? "—"}</td>
                    <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{formatMoney(p.amountMinor, p.currency)}</td>
                    <td className={`${td} text-ink-soft`}>
                      {[p.methodLabel, p.reference].filter(Boolean).join(" · ") || "—"}
                      {p.customerNote && <span className="block text-xs text-ink-faint">«{p.customerNote}»</span>}
                      {p.proofUrl && <span className="block text-xs text-ink-faint">Con comprobante</span>}
                      {p.infoRequested && <span className="block text-xs text-sev-med">Pediste más información: {p.infoRequested}</span>}
                    </td>
                    <td className={`${td} text-right whitespace-nowrap`}>
                      {has("payment.confirm") ? (
                        <Link href={`/dashboard/finanzas/pagos/${p.id}`} className="text-brass-strong underline underline-offset-4">Revisar y asignar</Link>
                      ) : (
                        <Link href={`/dashboard/finanzas/pagos/${p.id}`} className="text-ink-soft underline underline-offset-4">Ver</Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <SectionTitle action={<Link href="/dashboard/finanzas/proyeccion" className="text-xs text-brass-strong hover:underline">Ver proyección</Link>}>Próximos vencimientos</SectionTitle>
        {d.nextDeadlines.length === 0 ? (
          <Empty>No hay conceptos confirmados con vencimiento pendiente.</Empty>
        ) : (
          <Card className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line"><th className={th}>Vence</th><th className={th}>Cliente</th><th className={th}>Concepto</th><th className={th}>Barrica / vino</th><th className={`${th} text-right`}>Saldo</th><th className={th}>Estado</th></tr></thead>
              <tbody className="divide-y divide-line">
                {d.nextDeadlines.map((o) => (
                  <tr key={o.id} className="hover:bg-surface-2">
                    <td className={td}><Date_ d={o.dueDate} /></td>
                    <td className={td}><Link href={`/dashboard/finanzas/cuentas/${o.ownerId}`} className="hover:text-brass-strong">{o.ownerName}</Link></td>
                    <td className={td}>{o.label}{o.installmentCount > 1 && <span className="text-ink-faint"> · cuota {o.installmentNo}/{o.installmentCount}</span>}</td>
                    <td className={`${td} text-ink-soft`}>{[o.barrelNumber, o.productionLabel ?? o.periodLabel].filter(Boolean).join(" · ") || "—"}</td>
                    <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{formatMoney(o.outstanding, o.currency)}</td>
                    <td className={td}><StateBadge state={o.state} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>
    </div>
  );
}
