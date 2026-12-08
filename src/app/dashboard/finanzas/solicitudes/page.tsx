import { requireFinance } from "@/lib/finance/guard";
import { loadRequests } from "@/lib/finance/queries";
import { Card } from "@/components/ui/Card";
import { RequestTable } from "@/components/finance/Tables";
import { Empty, QuickLink, SectionTitle } from "@/components/finance/ui";

export default async function RequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireFinance("view");
  const sp = await searchParams;
  const all = await loadRequests();
  const rows = sp.estado ? all.filter((r) => r.state === sp.estado) : all;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        {s.perms.has("request") && <QuickLink href="/dashboard/finanzas/solicitudes/nueva" primary>Nueva solicitud</QuickLink>}
        <form className="flex gap-2 text-sm">
          <select name="estado" defaultValue={sp.estado ?? ""} className="border border-line-strong bg-surface-2 px-2 py-1.5">
            <option value="">Todas</option><option value="draft">Borradores</option><option value="issued">Emitidas</option><option value="partially_fulfilled">Cumplidas en parte</option><option value="fulfilled">Cumplidas</option><option value="expired">Vencidas</option><option value="cancelled">Anuladas</option>
          </select>
          <button className="border border-ink/40 px-3 py-1.5 text-[0.7rem] uppercase tracking-[0.14em] hover:border-ink">Filtrar</button>
        </form>
      </div>
      <SectionTitle>Solicitudes de pago</SectionTitle>
      <p className="text-sm text-ink-soft max-w-3xl">Una solicitud pide el pago de conceptos que ya existen: no crea deuda, y anularla no anula la deuda. Su estado se calcula con lo que el cliente todavía debe de esos conceptos.</p>
      {rows.length === 0 ? <Empty>Sin solicitudes.</Empty> : <Card className="p-0"><RequestTable rows={rows} perms={s.perms as Set<string>} showOwner /></Card>}
    </div>
  );
}
