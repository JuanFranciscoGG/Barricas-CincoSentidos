import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { listRegionOptions } from "@/lib/regions";
import { Card, CardTitle } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { PROJECT_STATUS_LABELS, type ProjectStatus } from "@/lib/enums";
import { createProject } from "@/lib/actions/projects";
import { requireStaffSession } from "@/lib/auth-guard";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaffSession();
  const { id } = await params;
  const customer = await prisma.customer.findUnique({ where: { id } });
  if (!customer) notFound();

  // Grouped by BARREL (permanent): each barrel lists every wine made in it,
  // current one first, then the previous ones from newest to oldest.
  const wineInclude = { bottling: { orderBy: [{ bottlingDate: "desc" as const }, { createdAt: "desc" as const }], take: 1 } };
  const [barrels, looseProjects, regions] = await Promise.all([
    prisma.barrel.findMany({
      where: { OR: [{ project: { customerId: id } }, { productions: { some: { customerId: id } } }] },
      orderBy: { number: "asc" },
      include: {
        project: { include: wineInclude },
        productions: { orderBy: [{ startDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], include: wineInclude },
      },
    }),
    // Projects that never had a barrel (should not happen, kept so nothing is hidden).
    prisma.wineProject.findMany({ where: { customerId: id, barrelId: null, barrels: { none: {} } }, orderBy: { createdAt: "desc" } }),
    listRegionOptions(),
  ]);
  const fmt = (d: Date) => d.toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link href="/dashboard/customers" className="text-sm text-ink-faint hover:text-brass-strong">
            ← Clientes
          </Link>
          <h1 className="text-2xl font-medium mt-1">{customer.name}</h1>
          <p className="text-sm text-ink-soft">
            {customer.email}
            {customer.phone ? ` · ${customer.phone}` : ""}
            {customer.country ? ` · ${customer.country}` : ""}
          </p>
          {customer.notes && (
            <p className="text-sm text-ink-faint mt-2 whitespace-pre-line">{customer.notes}</p>
          )}
        </div>
        <Link
          href={`/dashboard/customers/${customer.id}/edit`}
          className="text-sm font-medium text-brass-strong hover:underline shrink-0"
        >
          Editar
        </Link>
      </div>

      <div className="grid md:grid-cols-[1fr_320px] gap-6">
        <div className="flex flex-col gap-5">
          {barrels.map((b) => {
            const wines = [b.project, ...b.productions.filter((p) => p.id !== b.projectId)];
            return (
              <Card key={b.id} className="p-0 overflow-hidden">
                <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-line">
                  <div>
                    <span className="block text-xs uppercase tracking-wide text-ink-faint">Barrica</span>
                    <span className="font-mono text-lg font-semibold text-brass-strong">{b.number}</span>
                    {b.type && <span className="ml-2 text-sm text-ink-soft">{b.type}</span>}
                  </div>
                  <Link href={`/dashboard/barrels/${b.id}`}>
                    <Button variant="secondary" size="sm">Editar</Button>
                  </Link>
                </div>
                <ul className="divide-y divide-line">
                  {wines.map((w) => {
                    const current = w.id === b.projectId;
                    const bottling = w.bottling[0];
                    return (
                      <li key={w.id}>
                        <Link
                          href={current ? `/dashboard/barrels/${b.id}` : `/dashboard/barrels/${b.id}?produccion=${w.id}`}
                          className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-surface-2"
                        >
                          <div className="min-w-0">
                            <span className="block font-medium">
                              {w.variety} {w.vintage ?? ""} <span className="text-ink-faint font-normal">· {w.name}</span>
                            </span>
                            <span className="block text-xs text-ink-faint mt-0.5">
                              {w.startDate ? `Crianza desde ${fmt(w.startDate)}` : "Sin fecha de inicio"}
                              {w.agingEndDate ? ` hasta ${fmt(w.agingEndDate)}` : ""}
                              {bottling ? ` · Embotellado ${fmt(bottling.bottlingDate)}${bottling.bottleCount ? ` · ${bottling.bottleCount} botellas` : ""}` : ""}
                            </span>
                          </div>
                          {current ? (
                            <Badge tone="brass">{PROJECT_STATUS_LABELS[w.status as ProjectStatus]}</Badge>
                          ) : (
                            <Badge>Vino anterior</Badge>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}

          {looseProjects.map((p) => (
            <Card key={p.id}>
              <span className="block font-medium">{p.variety} {p.vintage ?? ""} · {p.name}</span>
              <span className="text-xs text-ink-faint">Sin barrica asociada</span>
            </Card>
          ))}

          {barrels.length === 0 && looseProjects.length === 0 && (
            <Card>
              <p className="text-sm text-ink-faint">Este cliente todavía no tiene barricas.</p>
            </Card>
          )}
        </div>

        <Card>
          <CardTitle>Nueva barrica</CardTitle>
          <p className="text-xs text-ink-faint mt-1">Crea la barrica con su primer vino. Los vinos siguientes se inician desde la barrica.</p>
          <form action={createProject} className="flex flex-col gap-3 mt-3">
            <input type="hidden" name="customerId" value={customer.id} />
            <Field label="Nombre del vino" htmlFor="name">
              <Input id="name" name="name" placeholder="Ej. El Malbec Demo" required />
            </Field>
            <Field label="Variedad" htmlFor="variety">
              <Input id="variety" name="variety" placeholder="Malbec" required />
            </Field>
            <Field label="Añada" htmlFor="vintage">
              <Input id="vintage" name="vintage" type="number" placeholder="2026" />
            </Field>
            <Field label="Región" htmlFor="originKnowledgeKey" hint="Solo las regiones guardadas en Conocimiento.">
              <Select id="originKnowledgeKey" name="originKnowledgeKey" defaultValue="">
                <option value="">Sin región por ahora</option>
                {regions.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.locationLine ? `${r.title} — ${r.locationLine}` : r.title}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Número de barrica" htmlFor="barrelNumber">
              <Input id="barrelNumber" name="barrelNumber" placeholder="CS-025" required />
            </Field>
            <Button type="submit" className="mt-1">
              Crear barrica
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
