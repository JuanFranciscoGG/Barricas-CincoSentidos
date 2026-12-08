import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { loadObligations, totalsOf } from "@/lib/finance/queries";
import { filtersToQuery, hasFilters, matchesObligation, obligationWhere, parseFilters } from "@/lib/finance/filters";
import { OBLIGATION_STATE_LABELS } from "@/lib/finance/rules";
import { Card } from "@/components/ui/Card";
import { ObligationTable } from "@/components/finance/Tables";
import { Empty, Kpi, Money, QuickLink, pick } from "@/components/finance/ui";

const sel = "border border-line-strong bg-surface-2 px-2 py-1.5 text-sm";
const lbl = "flex flex-col gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-ink-faint";

export default async function ObligationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireFinance("view");
  const f = parseFilters(await searchParams);
  const [all, owners, barrels, concepts] = await Promise.all([
    loadObligations(obligationWhere(f)),
    prisma.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.barrel.findMany({ orderBy: { number: "asc" }, select: { id: true, number: true } }),
    prisma.finConcept.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ]);
  const rows = all.filter((r) => matchesObligation(r, f));
  const totals = totalsOf(rows);
  const q = filtersToQuery(f);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">Cargos de todos los clientes</h2>
        <p className="text-sm text-ink-soft max-w-3xl">
          Cada cosa que se le cobró a un cliente (barrica, mantenimiento, botellas…), con cuánto era, cuánto pagó y cuánto le falta.
          Usá los filtros para encontrar, por ejemplo, todo lo vencido o lo que debe un cliente, y exportalo a Excel.
        </p>
      </div>
      <form className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2 items-end">
        <label className={lbl}>Cliente<select name="cliente" defaultValue={f.cliente ?? ""} className={sel}><option value="">Todos</option>{owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label className={lbl}>Barrica<select name="barrica" defaultValue={f.barrica ?? ""} className={sel}><option value="">Todas</option>{barrels.map((b) => <option key={b.id} value={b.id}>{b.number}</option>)}</select></label>
        <label className={lbl}>Concepto<select name="concepto" defaultValue={f.concepto ?? ""} className={sel}><option value="">Todos</option>{concepts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label className={lbl}>Moneda<select name="moneda" defaultValue={f.moneda ?? ""} className={sel}><option value="">Todas</option><option>USD</option><option>ARS</option><option>EUR</option></select></label>
        <label className={lbl}>Estado<select name="estado" defaultValue={f.estado ?? ""} className={sel}><option value="">Todos</option><option value="abiertos">Con saldo</option>{Object.entries(OBLIGATION_STATE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className={lbl}>Vence desde<input type="date" name="vtoDesde" defaultValue={f.vtoDesde ?? ""} className={sel} /></label>
        <label className={lbl}>Vence hasta<input type="date" name="vtoHasta" defaultValue={f.vtoHasta ?? ""} className={sel} /></label>
        <label className={lbl}>Año<input name="anio" defaultValue={f.anio ?? ""} placeholder="2027" inputMode="numeric" className={sel} /></label>
        <label className={lbl}>Producción<select name="vino" defaultValue={f.vino ?? ""} className={sel}><option value="">Todas</option><option value="actual">Vino actual</option><option value="historico">Vinos anteriores</option></select></label>
        <div className="flex gap-2 col-span-2">
          <button className="border border-ink/40 px-3 py-1.5 text-[0.7rem] uppercase tracking-[0.14em] hover:border-ink">Filtrar</button>
          {hasFilters(f) && <a href="/dashboard/finanzas/movimientos" className="px-2 py-1.5 text-xs text-ink-faint hover:text-ink">Limpiar</a>}
        </div>
      </form>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="Importe confirmado"><Money items={pick(totals, "charged")} /></Kpi>
        <Kpi label="Pagado"><Money items={pick(totals, "paid")} /></Kpi>
        <Kpi label="Saldo"><Money items={pick(totals, "outstanding")} /></Kpi>
        <Kpi label="Vencido" tone={totals.some((t) => t.overdue) ? "alert" : undefined}><Money items={pick(totals, "overdue")} /></Kpi>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs text-ink-faint">{rows.length} conceptos</span>
        {s.perms.has("export") && <QuickLink href={`/dashboard/finanzas/exportar/archivo?alcance=filtrado&${q}`}>Exportar lo filtrado (.xlsx)</QuickLink>}
        {s.perms.has("charge") && <QuickLink href="/dashboard/finanzas/cargos/nuevo">Generar cargo</QuickLink>}
      </div>

      {rows.length === 0 ? <Empty>No hay conceptos para estos filtros.</Empty> : <Card className="p-0"><ObligationTable rows={rows} perms={s.perms as Set<string>} showOwner /></Card>}
    </div>
  );
}
