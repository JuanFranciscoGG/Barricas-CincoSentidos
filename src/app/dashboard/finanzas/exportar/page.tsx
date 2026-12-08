import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { SectionTitle } from "@/components/finance/ui";

const sel = "border border-line-strong bg-surface-2 px-2 py-1.5 text-sm";
const lbl = "flex flex-col gap-1 text-[0.6rem] uppercase tracking-[0.14em] text-ink-faint";

export default async function ExportPage() {
  await requireFinance("export");
  const [owners, barrels] = await Promise.all([
    prisma.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.barrel.findMany({ orderBy: { number: "asc" }, select: { id: true, number: true } }),
  ]);
  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <SectionTitle>Exportar a Excel</SectionTitle>
      <p className="text-sm text-ink-soft">
        Un archivo .xlsx con datos reales de la base: resumen por cliente y por barrica, conceptos, cobros, solicitudes, catálogo de precios y próximos cobros.
        Números y fechas quedan como celdas numéricas, con filtros y encabezados. Los totales son por moneda y coinciden con las pantallas.
        Excel es solo un formato de salida: nada de lo que se edite en el archivo vuelve a la aplicación.
      </p>
      <a href="/dashboard/finanzas/exportar/archivo?alcance=completo" className="self-start bg-deep text-deep-ink hover:bg-brass px-4 py-2.5 text-xs uppercase tracking-[0.16em]">Descargar base completa</a>
      <form action="/dashboard/finanzas/exportar/archivo" method="get" className="grid sm:grid-cols-3 gap-3 items-end border border-line p-4">
        <input type="hidden" name="alcance" value="filtrado" />
        <label className={lbl}>Cliente<select name="cliente" className={sel}><option value="">Todos</option>{owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label className={lbl}>Barrica<select name="barrica" className={sel}><option value="">Todas</option>{barrels.map((b) => <option key={b.id} value={b.id}>{b.number}</option>)}</select></label>
        <label className={lbl}>Moneda<select name="moneda" className={sel}><option value="">Todas</option><option>USD</option><option>ARS</option><option>EUR</option></select></label>
        <label className={lbl}>Año<input name="anio" placeholder="2027" inputMode="numeric" className={sel} /></label>
        <label className={lbl}>Cobrado desde<input type="date" name="cobroDesde" className={sel} /></label>
        <label className={lbl}>Cobrado hasta<input type="date" name="cobroHasta" className={sel} /></label>
        <button className="sm:col-span-3 justify-self-start border border-ink/40 px-3 py-2 text-[0.7rem] uppercase tracking-[0.14em] hover:border-ink">Descargar filtrado</button>
      </form>
      <p className="text-xs text-ink-faint">También podés exportar desde «Conceptos» con los filtros de esa pantalla. Cada descarga queda registrada en la auditoría.</p>
    </div>
  );
}
