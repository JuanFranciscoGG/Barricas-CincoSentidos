import Link from "next/link";
import { requireFinance } from "@/lib/finance/guard";
import { loadForecast } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { formatMoney } from "@/lib/finance/format";
import { addMonths, isIsoDate } from "@/lib/finance/money";
import type { Grouping } from "@/lib/finance/rules";
import { Empty, SectionTitle, td, th } from "@/components/finance/ui";

const GROUPS: { id: Grouping; label: string }[] = [
  { id: "week", label: "Semana" },
  { id: "month", label: "Mes" },
  { id: "quarter", label: "Trimestre" },
  { id: "year", label: "Año" },
];

export default async function ForecastPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireFinance("view");
  const sp = await searchParams;
  const today = todayInArgentina();
  const g = (GROUPS.find((x) => x.id === sp.agrupar)?.id ?? "month") as Grouping;
  const from = sp.desde && isIsoDate(sp.desde) ? sp.desde : addMonths(today.slice(0, 7) + "-01", -3);
  const to = sp.hasta && isIsoDate(sp.hasta) ? sp.hasta : addMonths(today.slice(0, 7) + "-01", 12);
  const rows = await loadForecast(g, { from, to }, today);
  const currencies = [...new Set(rows.map((r) => r.currency))].sort((a, b) => (a === "USD" ? -1 : b === "USD" ? 1 : a.localeCompare(b)));

  return (
    <div className="flex flex-col gap-6">
      <SectionTitle>Proyección de cobros</SectionTitle>
      <p className="text-sm text-ink-soft max-w-3xl">
        <strong>Cobrado</strong>: pagos confirmados por fecha de pago. <strong>Vencido</strong>: lo que se debe y ya venció (se muestra en el período actual).
        <strong> Confirmado</strong>: deuda exigible que vence en ese período. <strong>Estimado</strong>: gastos futuros programados, todavía no exigibles —
        no es un ingreso asegurado. Conceptos sin vencimiento no aparecen. Cada moneda va por separado.
      </p>
      <form className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-ink-faint">Agrupar por
          <select name="agrupar" defaultValue={g} className="border border-line-strong bg-surface-2 px-2 py-1.5 text-sm normal-case tracking-normal">{GROUPS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-ink-faint">Desde<input type="date" name="desde" defaultValue={from} className="border border-line-strong bg-surface-2 px-2 py-1.5 text-sm" /></label>
        <label className="flex flex-col gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-ink-faint">Hasta<input type="date" name="hasta" defaultValue={to} className="border border-line-strong bg-surface-2 px-2 py-1.5 text-sm" /></label>
        <button className="border border-ink/40 px-3 py-2 text-[0.7rem] uppercase tracking-[0.14em] hover:border-ink">Ver</button>
        <Link href="/dashboard/finanzas/exportar" className="text-xs underline text-ink-soft">Exportar a Excel</Link>
      </form>
      {rows.length === 0 && <Empty>No hay cobros ni vencimientos en el rango elegido.</Empty>}
      {currencies.map((cur) => {
        const rs = rows.filter((r) => r.currency === cur);
        const tot = rs.reduce((a, r) => ({ collected: a.collected + r.collected, overdue: a.overdue + r.overdue, confirmed: a.confirmed + r.confirmed, estimated: a.estimated + r.estimated }), { collected: 0, overdue: 0, confirmed: 0, estimated: 0 });
        const max = Math.max(1, ...rs.map((r) => r.collected + r.overdue + r.confirmed + r.estimated));
        return (
          <section key={cur} className="flex flex-col gap-2">
            <h3 className="text-[0.7rem] uppercase tracking-[0.16em] text-ink-faint">{cur}</h3>
            <div className="overflow-x-auto border border-line">
              <table className="w-full text-sm">
                <thead className="bg-surface-2"><tr><th className={th}>Período</th><th className={`${th} text-right`}>Cobrado</th><th className={`${th} text-right`}>Vencido</th><th className={`${th} text-right`}>Confirmado</th><th className={`${th} text-right`}>Estimado</th><th className={th}><span className="sr-only">Gráfico</span></th></tr></thead>
                <tbody className="divide-y divide-line">
                  {rs.map((r) => (
                    <tr key={r.key}>
                      <td className={td}>{r.label}</td>
                      <td className={`${td} text-right tabular-nums`}>{r.collected ? formatMoney(r.collected, cur) : "—"}</td>
                      <td className={`${td} text-right tabular-nums ${r.overdue ? "text-sev-high" : ""}`}>{r.overdue ? formatMoney(r.overdue, cur) : "—"}</td>
                      <td className={`${td} text-right tabular-nums`}>{r.confirmed ? formatMoney(r.confirmed, cur) : "—"}</td>
                      <td className={`${td} text-right tabular-nums text-ink-faint`}>{r.estimated ? formatMoney(r.estimated, cur) : "—"}</td>
                      <td className={`${td} w-48`} aria-hidden>
                        <div className="flex h-2.5 bg-surface-2">
                          <span style={{ width: `${(r.collected / max) * 100}%` }} className="bg-ink" />
                          <span style={{ width: `${(r.overdue / max) * 100}%` }} className="bg-sev-high" />
                          <span style={{ width: `${(r.confirmed / max) * 100}%` }} className="bg-brass" />
                          <span style={{ width: `${(r.estimated / max) * 100}%` }} className="bg-line-strong" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-ink font-medium">
                  <tr><td className={td}>Total {cur}</td><td className={`${td} text-right tabular-nums`}>{formatMoney(tot.collected, cur)}</td><td className={`${td} text-right tabular-nums`}>{formatMoney(tot.overdue, cur)}</td><td className={`${td} text-right tabular-nums`}>{formatMoney(tot.confirmed, cur)}</td><td className={`${td} text-right tabular-nums`}>{formatMoney(tot.estimated, cur)}</td><td /></tr>
                </tfoot>
              </table>
            </div>
          </section>
        );
      })}
      {rows.length > 0 && <p className="text-xs text-ink-faint">Barra: <span className="inline-block w-2 h-2 bg-ink" /> cobrado · <span className="inline-block w-2 h-2 bg-sev-high" /> vencido · <span className="inline-block w-2 h-2 bg-brass" /> confirmado · <span className="inline-block w-2 h-2 bg-line-strong" /> estimado</p>}
    </div>
  );
}
