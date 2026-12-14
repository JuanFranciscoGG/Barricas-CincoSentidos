import Link from "next/link";
import { requireFinance } from "@/lib/finance/guard";
import { ACCOUNT_STATUS_LABELS, loadAccounts, type AccountStatus } from "@/lib/finance/queries";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Date_, Empty, Money, pick, td, th } from "@/components/finance/ui";

const STATUS_TONE: Record<AccountStatus, "neutral" | "brass" | "high" | "med" | "low"> = { overdue: "high", outstanding: "med", credit: "brass", clear: "low", empty: "neutral" };
const SORTS: Record<string, string> = { nombre: "Nombre", saldo: "Mayor saldo", vencido: "Mayor vencido", vencimiento: "Próximo vencimiento" };

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireFinance("view");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().toLowerCase();
  const estado = sp.estado as AccountStatus | undefined;
  const orden = sp.orden && SORTS[sp.orden] ? sp.orden : "nombre";
  const all = await loadAccounts();

  let rows = all.filter((a) => {
    if (estado && a.status !== estado) return false;
    if (!q) return true;
    return [a.name, a.email ?? "", a.phone ?? "", ...a.barrels.map((b) => b.number)].some((s) => s.toLowerCase().includes(q));
  });
  // Sorting by amount compares within the first currency (USD first): currencies are never mixed.
  const main = (a: (typeof all)[number], f: "outstanding" | "overdue") => a.totals[0]?.[f] ?? 0;
  rows = [...rows].sort((a, b) =>
    orden === "saldo" ? main(b, "outstanding") - main(a, "outstanding") :
    orden === "vencido" ? main(b, "overdue") - main(a, "overdue") :
    orden === "vencimiento" ? (a.nextDue?.date ?? "9999").localeCompare(b.nextDue?.date ?? "9999") :
    a.name.localeCompare(b.name, "es")
  );

  return (
    <div className="flex flex-col gap-4">
      <form className="flex flex-wrap items-end gap-3 text-sm">
        <input name="q" defaultValue={sp.q ?? ""} placeholder="Buscar por nombre, email o barrica" className="border border-line-strong bg-surface-2 px-3 py-2 min-w-[260px]" />
        <select name="estado" defaultValue={estado ?? ""} className="border border-line-strong bg-surface-2 px-2 py-2">
          <option value="">Todos los estados</option>
          {Object.entries(ACCOUNT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select name="orden" defaultValue={orden} className="border border-line-strong bg-surface-2 px-2 py-2">
          {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="border border-ink/40 px-3 py-2 text-[0.7rem] uppercase tracking-[0.14em] hover:border-ink">Filtrar</button>
        <span className="text-xs text-ink-faint">{rows.length} de {all.length} cuentas · cada cuenta es un cliente (responsable financiero)</span>
      </form>

      {rows.length === 0 ? (
        <Empty>No hay cuentas que coincidan. Los clientes se dan de alta en «Clientes».</Empty>
      ) : (
        <Card className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>Cliente</th><th className={th}>Barricas</th><th className={th}>Vinos activos</th>
                <th className={`${th} text-right`}>Cargos</th><th className={`${th} text-right`}>Pagado</th><th className={`${th} text-right`}>Saldo</th><th className={`${th} text-right`}>Vencido</th>
                <th className={`${th} text-right`}>Estimado</th><th className={`${th} text-right`}>A favor</th><th className={th}>Próximo vto.</th><th className={th}>Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((a) => (
                <tr key={a.ownerId} className="hover:bg-surface-2">
                  <td className={td}>
                    <Link href={`/dashboard/finanzas/cuentas/${a.ownerId}`} className="font-medium hover:text-brass-strong">{a.name}</Link>
                    {a.pendingPayments > 0 && <div className="text-xs text-sev-med">{a.pendingPayments} pago(s) a confirmar</div>}
                  </td>
                  <td className={`${td} font-mono text-xs`}>{a.barrels.map((b) => <span key={b.id} className={`block ${b.active ? "" : "text-ink-faint line-through"}`}>{b.number}</span>)}{a.barrels.length === 0 && "—"}</td>
                  <td className={`${td} text-xs text-ink-soft`}>{a.activeProductions.map((p) => <span key={p} className="block">{p}</span>)}{a.activeProductions.length === 0 && "—"}</td>
                  <td className={`${td} text-right`}><Money items={pick(a.totals, "charged")} /></td>
                  <td className={`${td} text-right`}><Money items={pick(a.totals, "paid")} /></td>
                  <td className={`${td} text-right font-medium`}><Money items={pick(a.totals, "outstanding")} /></td>
                  <td className={`${td} text-right text-sev-high`}><Money items={pick(a.totals, "overdue")} /></td>
                  <td className={`${td} text-right text-ink-soft`}><Money items={pick(a.totals, "scheduled")} /></td>
                  <td className={`${td} text-right text-brass-strong`}><Money items={pick(a.totals, "credit")} /></td>
                  <td className={td}>{a.nextDue ? <><Date_ d={a.nextDue.date} /><div className="text-xs text-ink-faint">{a.nextDue.label}</div></> : "—"}</td>
                  <td className={td}><Badge tone={STATUS_TONE[a.status]}>{ACCOUNT_STATUS_LABELS[a.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
