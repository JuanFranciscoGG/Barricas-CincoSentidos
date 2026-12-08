import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { loadObligations, loadPayments, loadRequests, totalsOf, type ObligationRow } from "@/lib/finance/queries";
import { creditByCurrency } from "@/lib/finance/rules";
import { todayInArgentina } from "@/lib/finance/compute";
import { Card } from "@/components/ui/Card";
import { NoteForm, RefundForm } from "@/components/finance/Actions";
import { ObligationTable, PaymentTable, RequestTable } from "@/components/finance/Tables";
import { Empty, Kpi, Money, QuickLink, SectionTitle, pick } from "@/components/finance/ui";
import { AUDIT_LABELS } from "@/lib/finance/labels";

type Group = { key: string; title: string; subtitle?: string; rows: ObligationRow[] };

/** Barrel -> (ownership charges, current wine, previous wines). Rows without barrel go last. */
function groupRows(rows: ObligationRow[]) {
  const barrels = new Map<string, { number: string; groups: Map<string, Group> }>();
  for (const r of rows) {
    const bKey = r.barrelId ?? "_none";
    const b = barrels.get(bKey) ?? { number: r.barrelNumber ?? "Sin barrica", groups: new Map() };
    const gKey = r.productionId ?? "_barrel";
    const title = r.productionId ? (r.productionLabel ?? "Vino") : r.barrelId ? "Barrica (propiedad y mantenimiento)" : "Conceptos generales";
    const g = b.groups.get(gKey) ?? { key: gKey, title, subtitle: r.productionId ? (r.productionIsCurrent ? "Vino actual" : "Vino anterior") : undefined, rows: [] };
    g.rows.push(r);
    b.groups.set(gKey, g);
    barrels.set(bKey, b);
  }
  return [...barrels.entries()].sort(([a], [b]) => (a === "_none" ? 1 : b === "_none" ? -1 : 0)).map(([id, b]) => ({
    id,
    number: b.number,
    groups: [...b.groups.values()].sort((x, y) => (x.key === "_barrel" ? -1 : y.key === "_barrel" ? 1 : x.subtitle === "Vino actual" ? -1 : y.subtitle === "Vino actual" ? 1 : 0)),
  }));
}

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireFinance("view");
  const { id } = await params;
  const owner = await prisma.owner.findUnique({ where: { id }, include: { assignments: { include: { barrel: { select: { id: true, number: true } } }, orderBy: { startedAt: "asc" } } } });
  if (!owner) notFound();
  const today = todayInArgentina();
  const [rows, payments, requests, notes, history, methods] = await Promise.all([
    loadObligations({ ownerId: id }, today),
    loadPayments({ ownerId: id }),
    loadRequests({ ownerId: id }, today),
    prisma.finNote.findMany({ where: { ownerId: id }, orderBy: { createdAt: "desc" } }),
    s.perms.has("audit") ? prisma.auditLog.findMany({ where: { targetType: "Owner", targetId: id, action: { startsWith: "finance." } }, orderBy: { createdAt: "desc" }, take: 60 }) : Promise.resolve([]),
    prisma.finPaymentMethod.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  const totals = totalsOf(rows);
  const credit = [...creditByCurrency(payments.map((p) => ({ kind: p.kind, status: p.status, currency: p.currency, amountMinor: p.amountMinor, allocatedMinor: p.allocatedMinor })))].map(([currency, amount]) => ({ currency, amount })).filter((c) => c.amount > 0);
  const groups = groupRows(rows);
  const perms = s.perms as Set<string>;
  const q = `?owner=${id}`;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/dashboard/finanzas/cuentas" className="text-sm text-ink-faint hover:text-brass-strong">← Cuentas</Link>
          <h2 className="text-2xl font-medium mt-1">{owner.name}</h2>
          <p className="text-sm text-ink-soft">{[owner.email, owner.phone].filter(Boolean).join(" · ") || "Sin datos de contacto"}</p>
          <p className="text-xs text-ink-faint mt-1">
            Barricas:{" "}
            {owner.assignments.length === 0 ? "ninguna" : owner.assignments.map((a, i) => (
              <span key={a.id}>{i > 0 && ", "}<Link href={`/dashboard/barrels/${a.barrel.id}`} className={`font-mono hover:text-brass-strong ${a.endedAt ? "line-through" : ""}`}>{a.barrel.number}</Link></span>
            ))}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {perms.has("charge") && <QuickLink href={`/dashboard/finanzas/cargos/nuevo${q}`} primary>Generar cargo</QuickLink>}
          {perms.has("payment.register") && <QuickLink href={`/dashboard/finanzas/pagos/nuevo${q}`} primary>Registrar pago</QuickLink>}
          {perms.has("request") && <QuickLink href={`/dashboard/finanzas/solicitudes/nueva${q}`}>Solicitar pago</QuickLink>}
          {perms.has("charge") && <QuickLink href={`/dashboard/finanzas/plantillas/aplicar${q}`}>Aplicar plantilla</QuickLink>}
          {perms.has("charge") && <QuickLink href={`/dashboard/finanzas/saldo-inicial${q}`}>Saldo inicial</QuickLink>}
          {perms.has("export") && <QuickLink href={`/dashboard/finanzas/exportar/archivo?cliente=${id}`}>Exportar</QuickLink>}
        </div>
      </div>

      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Kpi label="Cargos confirmados"><Money items={pick(totals, "charged")} /></Kpi>
        <Kpi label="Pagado"><Money items={pick(totals, "paid")} /></Kpi>
        <Kpi label="Saldo"><Money items={pick(totals, "outstanding")} empty="Al día" /></Kpi>
        <Kpi label="Vencido" tone={totals.some((t) => t.overdue) ? "alert" : undefined}><Money items={pick(totals, "overdue")} /></Kpi>
        <Kpi label="Estimado a futuro" hint="No se debe todavía"><Money items={pick(totals, "scheduled")} /></Kpi>
        <Kpi label="Saldo a favor"><Money items={credit} /></Kpi>
      </section>

      <section className="flex flex-col gap-4">
        <SectionTitle>Conceptos por barrica y vino</SectionTitle>
        {groups.length === 0 && <Empty>Todavía no hay conceptos en esta cuenta. Usá «Generar cargo», «Aplicar plantilla» o «Saldo inicial».</Empty>}
        {groups.map((b) => (
          <Card key={b.id} className="p-0">
            <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-3">
              <span className="font-mono text-brass-strong font-semibold">{b.number}</span>
              {b.id !== "_none" && <Link href={`/dashboard/barrels/${b.id}`} className="text-xs text-ink-faint hover:text-brass-strong">Ver barrica →</Link>}
            </div>
            {b.groups.map((g) => {
              const t = totalsOf(g.rows);
              return (
                <div key={g.key} className="border-b border-line last:border-b-0">
                  <div className="px-4 pt-3 flex flex-wrap items-baseline justify-between gap-2">
                    <div><span className="font-medium">{g.title}</span>{g.subtitle && <span className="ml-2 text-xs text-ink-faint">{g.subtitle}</span>}</div>
                    <div className="text-xs text-ink-soft flex gap-4"><span>Saldo <Money items={pick(t, "outstanding")} empty="0" /></span></div>
                  </div>
                  <ObligationTable rows={g.rows} perms={perms} showContext={false} />
                </div>
              );
            })}
          </Card>
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle action={perms.has("payment.register") ? <Link href={`/dashboard/finanzas/pagos/nuevo${q}`} className="text-xs text-brass-strong hover:underline">Registrar pago</Link> : undefined}>Pagos</SectionTitle>
        {payments.length === 0 ? <Empty>Sin pagos registrados.</Empty> : <Card className="p-0"><PaymentTable rows={payments} perms={perms} /></Card>}
        {perms.has("reverse") && <RefundForm ownerId={id} credits={credit} methods={methods.map((m) => ({ id: m.id, name: m.name }))} today={today} />}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>Solicitudes de pago</SectionTitle>
        {requests.length === 0 ? <Empty>Sin solicitudes.</Empty> : <Card className="p-0"><RequestTable rows={requests} perms={perms} /></Card>}
      </section>

      <section className="grid md:grid-cols-2 gap-6">
        <div className="flex flex-col gap-3">
          <SectionTitle>Notas internas</SectionTitle>
          <NoteForm ownerId={id} />
          <ul className="flex flex-col gap-2">
            {notes.map((n) => (
              <li key={n.id} className="text-sm border-l-2 border-line pl-3">
                <div className="whitespace-pre-line">{n.body}</div>
                <div className="text-xs text-ink-faint">{n.createdByName ?? "—"} · {n.createdAt.toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}</div>
              </li>
            ))}
          </ul>
        </div>
        {perms.has("audit") && (
          <div className="flex flex-col gap-3">
            <SectionTitle>Historial financiero</SectionTitle>
            <ul className="flex flex-col gap-1.5 text-xs max-h-[420px] overflow-y-auto">
              {history.map((h) => (
                <li key={h.id} className="border-b border-line pb-1.5">
                  <span className="text-ink-faint">{h.createdAt.toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}</span> · {h.actorName ?? h.actorType} · <span className="font-medium">{AUDIT_LABELS[h.action] ?? h.action}</span>
                </li>
              ))}
              {history.length === 0 && <li className="text-ink-faint">Sin movimientos.</li>}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
