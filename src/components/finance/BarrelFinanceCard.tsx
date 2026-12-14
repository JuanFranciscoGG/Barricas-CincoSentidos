import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { loadObligations, totalsOf } from "@/lib/finance/queries";
import { minorToDecimal } from "@/lib/finance/money";
import { Money, pick } from "./ui";
import { ResponsibilityEditor } from "./ResponsibilityEditor";

/** Finance summary of a barrel on its admin page (staff with finance "view" permission only). */
export async function BarrelFinanceCard({ barrelId, canCharge }: { barrelId: string; canCharge: boolean }) {
  const [rows, owners, resp] = await Promise.all([
    loadObligations({ charge: { barrelId } }),
    prisma.barrelOwnership.findMany({ where: { barrelId, endedAt: null }, select: { owner: { select: { id: true, name: true } } } }),
    prisma.finResponsibility.findMany({ where: { barrelId }, select: { ownerId: true, percent: true } }),
  ]);
  const totals = totalsOf(rows);
  const scheduled = rows.filter((r) => r.state === "scheduled").length;
  const active = owners.map((o) => o.owner);
  return (
    <section className="border border-line p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[0.7rem] uppercase tracking-[0.16em] text-ink-faint">Finanzas de la barrica</h2>
        <div className="flex flex-wrap gap-3 text-xs">
          <Link className="underline" href={`/dashboard/finanzas/movimientos?barrica=${barrelId}`}>Ver conceptos</Link>
          {canCharge && <Link className="underline" href={`/dashboard/finanzas/cargos/nuevo?barrica=${barrelId}`}>Cargo rápido</Link>}
          {canCharge && <Link className="underline" href={`/dashboard/finanzas/plantillas/aplicar?barrica=${barrelId}`}>Aplicar plantilla</Link>}
          {active.map((o) => <Link key={o.id} className="underline" href={`/dashboard/finanzas/cuentas/${o.id}`}>Cuenta de {o.name}</Link>)}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-faint">Sin conceptos registrados.</p>
      ) : (
        <dl className="grid sm:grid-cols-4 gap-3 text-sm">
          <div><dt className="text-xs text-ink-faint">Total cargos</dt><dd><Money items={pick(totals, "charged")} /></dd></div>
          <div><dt className="text-xs text-ink-faint">Pagado</dt><dd><Money items={pick(totals, "paid")} /></dd></div>
          <div><dt className="text-xs text-ink-faint">Saldo</dt><dd><Money items={pick(totals, "outstanding")} /></dd></div>
          <div><dt className="text-xs text-ink-faint">Vencido</dt><dd><Money items={pick(totals, "overdue")} className="text-sev-high" /></dd>{scheduled > 0 && <span className="text-xs text-ink-faint">{scheduled} estimado(s) aparte</span>}</div>
        </dl>
      )}
      {active.length > 1 && (
        <details open={!resp.length}>
          <summary className="text-sm cursor-pointer">Reparto entre clientes {resp.length ? "" : <span className="text-sev-med">· sin definir</span>}</summary>
          <p className="text-xs text-ink-faint my-2">Se usa por defecto en cargos, plantillas y lotes. No cambia cargos ya generados.</p>
          {canCharge ? (
            <ResponsibilityEditor barrelId={barrelId} owners={active} current={Object.fromEntries(resp.map((r) => [r.ownerId, minorToDecimal(Math.round(Number(r.percent.toString()) * 100)).replace(/\.00$/, "")]))} />
          ) : (
            <ul className="text-sm">{resp.map((r) => <li key={r.ownerId}>{active.find((o) => o.id === r.ownerId)?.name ?? "Ex cliente"}: {r.percent.toString()} %</li>)}</ul>
          )}
        </details>
      )}
    </section>
  );
}
