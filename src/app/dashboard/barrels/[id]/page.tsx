import { ActionForm, SubmitButton } from "@/components/ui/ActionForm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { Card, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Field";
import { PROJECT_STATUS_LABELS, BARREL_STATUS_LABELS, type ProjectStatus, type BarrelStatus } from "@/lib/enums";
import { createStage } from "@/lib/actions/operations";
import { updateStory } from "@/lib/actions/story";
import { DuelaCard } from "@/components/DuelaCard";
import { publicWineUrl } from "@/lib/url";
import { barrelPath, productionPath } from "@/lib/admin-routes";
import { listBarrelProductions, resolveAdminProduction, wineLabel } from "@/lib/productions";
import { requireStaffSession } from "@/lib/auth-guard";
import { BottlingEditForm } from "@/components/project/BottlingEditForm";
import { updateBottlingRecordAction } from "@/lib/actions/bottling";
import { toDateInputValue } from "@/lib/dates";
import { getInventory } from "@/lib/owners/service";
import { barrelPinBadge } from "@/app/dashboard/owners/status";
import { can } from "@/lib/finance/permissions";
import { BarrelFinanceCard } from "@/components/finance/BarrelFinanceCard";

/**
 * Barrel details: everything about the barrel and its wine project in one place
 * (data, stages, history, story, public link). PIN, owners and bottle
 * allocations live one click away on the admin-only "Ver PIN" page.
 */
export default async function BarrelDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ logged?: string; nueva?: string; produccion?: string; cargos?: string; plantilla?: string; omitidos?: string; motivo?: string; creada?: string }>;
}) {
  const staff = await requireStaffSession();
  const { id: barrelId } = await params;
  const { logged, nueva, produccion, cargos, plantilla, omitidos, motivo, creada } = await searchParams;
  const base = barrelPath(barrelId);

  // The barrel's current wine, or one of its previous wines (?produccion=). An id
  // that is not a wine of this barrel 404s.
  const selected = await resolveAdminProduction(barrelId, produccion);
  if (!selected) notFound();
  const id = selected.projectId;
  const isCurrent = selected.isCurrent;
  const pid = isCurrent ? null : id;
  const isAdmin = staff.role === "owner_admin";

  const project = await prisma.wineProject.findUnique({
    where: { id },
    include: {
      customer: true,
      barrels: true,
      stages: { orderBy: { sortOrder: "asc" } },
      operations: {
        include: { operationType: true, barrel: true },
        orderBy: { date: "desc" },
      },
      story: true,
      bottling: { orderBy: [{ bottlingDate: "desc" }, { createdAt: "desc" }], take: 1 },
    },
  });

  if (!project) notFound();
  const latestBottling = project.bottling[0] ?? null;

  const barrel = await prisma.barrel.findUniqueOrThrow({ where: { id: barrelId } });
  const productions = await listBarrelProductions(barrelId);
  const adminInfo = isAdmin && isCurrent
    ? await Promise.all([
        getInventory(barrelId),
        prisma.barrelOwnership.count({ where: { barrelId, endedAt: null, owner: { status: "active" } } }),
      ])
    : null;

  // Stops on the recorded aging end date (finished or previous wine).
  const daysAging = project.startDate
    ? Math.floor(((project.agingEndDate ?? new Date()).getTime() - project.startDate.getTime()) / 86_400_000)
    : null;
  const fmt = (d: Date) => d.toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="flex flex-col gap-8">
      {logged && (
        <div className="rounded-md bg-sev-low-bg text-sev-low px-4 py-2.5 text-sm">
          Operación registrada.
        </div>
      )}
      {nueva && (
        <div className="rounded-md bg-sev-low-bg text-sev-low px-4 py-2.5 text-sm">
          Nueva producción iniciada. El vino anterior quedó en el historial de la barrica con toda su información.
        </div>
      )}
      {cargos !== undefined && cargos !== "0" && (
        <div className="rounded-md bg-sev-low-bg text-sev-low px-4 py-2.5 text-sm">
          Se generaron {cargos} cargo(s) automáticos{plantilla ? ` con la plantilla «${plantilla}»` : ""}. Lo que vence más adelante
          (mantenimiento, embotellado) quedó como estimado, con su fecha.
          {omitidos && <span className="block text-xs mt-1">No se generaron: {omitidos}.</span>}
          <Link href={`/dashboard/finanzas/movimientos?barrica=${barrelId}`} className="block text-xs underline underline-offset-2 mt-1">
            Ver los cargos de la barrica
          </Link>
        </div>
      )}
      {creada && !barrel.pinHash && (
        <div className="rounded-md border border-brass-strong/40 bg-brass-tint px-4 py-2.5 text-sm flex flex-wrap items-center justify-between gap-2">
          <span>Último paso: mandale a los clientes el enlace para elegir el PIN de la barrica.</span>
          <Link href={barrelPath(barrelId, "/pin")} className="text-xs font-semibold uppercase tracking-wide underline underline-offset-2">
            Generar enlace y mandarlo por WhatsApp →
          </Link>
        </div>
      )}
      {cargos === "0" && (
        <div className="rounded-md bg-sev-med-bg text-sev-med px-4 py-2.5 text-sm">
          No se generaron cargos automáticos{motivo ? `: ${motivo}` : "."}
          <Link href={`/dashboard/finanzas/plantillas/aplicar?barrica=${barrelId}`} className="block text-xs underline underline-offset-2 mt-1">
            Aplicar una plantilla a mano
          </Link>
        </div>
      )}
      {!isCurrent && (
        <div className="rounded-md bg-sev-med-bg text-sev-med px-4 py-2.5 text-sm flex flex-wrap items-center justify-between gap-2">
          <span>Estás viendo un vino anterior de esta barrica. Podés completar o corregir su información; el cliente lo ve en «Mis vinos de la barrica».</span>
          <Link href={base} className="font-medium underline underline-offset-2">Ir al vino actual</Link>
        </div>
      )}

      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <Link href="/dashboard/barrels" className="text-sm text-ink-faint hover:text-brass-strong">
            ← Barricas
          </Link>
          {isAdmin ? (
            <Link href={`/dashboard/owners?q=${encodeURIComponent(barrel.number)}`} className="block text-sm text-ink-faint hover:text-brass-strong mt-1">
              {project.customer.name}
            </Link>
          ) : (
            <span className="block text-sm text-ink-faint mt-1">{project.customer.name}</span>
          )}
          <h1 className="text-2xl font-medium mt-0.5">
            <span className="font-mono text-brass-strong">{barrel.number}</span> · {project.name}
          </h1>
          <p className="text-sm text-ink-soft mt-1">
            {project.variety} {project.vintage ?? ""} · {project.origin}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {project.agingEndDate && project.status === "aging" ? (
            <Badge tone="brass">Crianza finalizada</Badge>
          ) : (
            <Badge tone="brass">{PROJECT_STATUS_LABELS[project.status as ProjectStatus]}</Badge>
          )}
          <Link href={productionPath(barrelId, "/edit", pid)}>
            <Button variant="secondary">Editar datos</Button>
          </Link>
          {isCurrent && (
            <Link href={`${base}/notes`}>
              <Button variant="secondary">Notas de «Lo último»</Button>
            </Link>
          )}
          <Link href={productionPath(barrelId, "/bottling/new", pid)}>
            <Button variant="secondary">Registrar embotellado</Button>
          </Link>
          <Link href={productionPath(barrelId, "/log", pid)}>
            <Button>Registrar operación</Button>
          </Link>
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-4">
        <Card>
          <span className="text-xs uppercase tracking-wide text-ink-faint">Días en crianza</span>
          <p className="text-3xl font-display mt-1">{daysAging ?? "—"}</p>
        </Card>
        <Card>
          <span className="text-xs uppercase tracking-wide text-ink-faint">Volumen</span>
          <p className="text-3xl font-display mt-1">{project.volumeLiters ?? "—"} L</p>
        </Card>
        <Card>
          <span className="text-xs uppercase tracking-wide text-ink-faint">Alcohol</span>
          <p className="text-3xl font-display mt-1">{project.alcohol ?? "—"}%</p>
        </Card>
      </div>

      <Card>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <CardTitle>Vinos de esta barrica</CardTitle>
            <p className="text-sm text-ink-soft">
              Cada vino es una producción independiente. El cliente sigue el vino actual con la misma tarjeta NFC y ve los
              anteriores en «Mis vinos de la barrica».
            </p>
          </div>
          {isAdmin && isCurrent && (
            <Link href={`${base}/production/new`}>
              <Button variant="secondary">Iniciar nueva producción</Button>
            </Link>
          )}
        </div>
        <ul className="flex flex-col divide-y divide-line mt-3">
          {productions.map((p) => {
            const active = p.id === project.id;
            const bottling = p.bottling[0];
            return (
              <li key={p.id} className="flex items-center justify-between gap-4 py-3">
                <span className="min-w-0">
                  <Link
                    href={p.isCurrent ? base : productionPath(barrelId, "", p.id)}
                    className={`font-medium hover:text-brass-strong ${active ? "text-brass-strong" : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    {wineLabel(p)} · {p.name}
                  </Link>
                  <span className="block text-xs text-ink-faint mt-0.5">
                    {p.startDate ? `Crianza desde ${fmt(p.startDate)}` : "Sin fecha de inicio"}
                    {p.agingEndDate ? ` hasta ${fmt(p.agingEndDate)}` : ""}
                    {bottling ? ` · Embotellado ${fmt(bottling.bottlingDate)}${bottling.bottleCount ? ` · ${bottling.bottleCount} botellas` : ""}` : ""}
                  </span>
                </span>
                <Badge tone={p.isCurrent ? "brass" : undefined}>{p.isCurrent ? "Actual" : "Anterior"}</Badge>
              </li>
            );
          })}
        </ul>
      </Card>

      {isCurrent && can(staff.role, "view") && <BarrelFinanceCard barrelId={barrelId} canCharge={can(staff.role, "charge")} />}

      <div className="grid md:grid-cols-2 gap-5">
        <Card>
          <CardTitle>Barricas</CardTitle>
          <ul className="flex flex-col gap-3 mt-2">
            {(isCurrent ? project.barrels : [barrel]).map((b) => (
              <li key={b.id} className="flex items-center justify-between">
                <span>
                  <Link href={barrelPath(b.id)} className="font-mono text-sm font-semibold text-brass-strong hover:underline">{b.number}</Link>
                  <span className="block text-xs text-ink-faint">{b.type}</span>
                </span>
                <Badge>{BARREL_STATUS_LABELS[b.status as BarrelStatus]}</Badge>
              </li>
            ))}
            {isCurrent && project.barrels.length === 0 && (
              <p className="text-sm text-ink-faint">Sin barricas asociadas todavía.</p>
            )}
          </ul>
        </Card>

        {/* The NFC/QR link belongs to the barrel: it never changes between wines. */}
        <DuelaCard url={publicWineUrl(barrel.publicToken)} />

        {adminInfo && (
          <Card>
            <CardTitle>Acceso, clientes e inventario</CardTitle>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm mt-3">
              <dt className="text-ink-faint">PIN</dt>
              <dd><Badge tone={barrelPinBadge(barrel).tone}>{barrelPinBadge(barrel).label}</Badge></dd>
              <dt className="text-ink-faint">Clientes activos</dt>
              <dd>{adminInfo[1]}</dd>
              <dt className="text-ink-faint">Embotelladas</dt>
              <dd>{adminInfo[0].bottled ? adminInfo[0].total : "Todavía sin embotellar"}</dd>
              <dt className="text-ink-faint">Asignadas · dedicadas</dt>
              <dd>{adminInfo[0].allocated} · {adminInfo[0].giftedTotal}</dd>
              <dt className="text-ink-faint">Sin asignar</dt>
              <dd>{adminInfo[0].unallocated}</dd>
            </dl>
            <Link href={`${base}/pin`} className="inline-block mt-4 text-sm text-brass-strong underline underline-offset-4">
              Ver PIN, clientes y botellas →
            </Link>
          </Card>
        )}

        <Card>
          <CardTitle>Historia de la barrica</CardTitle>
          <p className="text-sm text-ink-soft mb-4">
            El cliente cuenta su historia de palabra — vos la transcribís acá. Se muestra en la
            página pública de la barrica cuando está marcada como visible.
          </p>
          <ActionForm action={updateStory} className="flex flex-col gap-3">
            <input type="hidden" name="projectId" value={project.id} />
            <Textarea
              name="text"
              rows={5}
              defaultValue={project.story?.text ?? ""}
              placeholder="Por ejemplo: esta barrica es para el casamiento de mi hija…"
              className="font-display text-base leading-relaxed"
            />
            <label className="flex items-center gap-2 text-sm text-ink-soft">
              <input
                type="checkbox"
                name="visible"
                defaultChecked={project.story?.visible ?? false}
                className="accent-brass"
              />
              Mostrar esta historia en la página pública de la barrica
            </label>
            <SubmitButton variant="secondary" size="sm" className="self-start">
              Guardar historia
            </SubmitButton>
          </ActionForm>
        </Card>

        {latestBottling && (
          <Card>
            <CardTitle>Embotellado</CardTitle>
            <div className="mt-3">
              <BottlingEditForm
                action={updateBottlingRecordAction.bind(null, latestBottling.id)}
                values={{
                  bottlingDate: toDateInputValue(latestBottling.bottlingDate),
                  bottleCount: latestBottling.bottleCount?.toString() ?? "",
                  litersObtained: latestBottling.litersObtained?.toString() ?? "",
                  bottleCountEstimated: latestBottling.bottleCountEstimated,
                }}
              />
            </div>
          </Card>
        )}

        <Card>
          <CardTitle>Etapas</CardTitle>
          <ul className="flex flex-col gap-2.5 mt-2">
            {project.stages.map((s) => (
              <li key={s.id} className="flex items-center justify-between text-sm">
                <span className={s.completedAt ? "text-ink-faint line-through" : "font-medium"}>
                  {s.name}
                </span>
                <span className="text-xs text-ink-faint">
                  {s.completedAt
                    ? "Completa"
                    : s.startedAt
                      ? "En curso"
                      : "Pendiente"}
                </span>
              </li>
            ))}
          </ul>
          <ActionForm resetOnSuccess action={createStage} className="flex gap-2 mt-4">
            <input type="hidden" name="projectId" value={project.id} />
            <Input name="name" placeholder="Nueva etapa" className="text-sm" />
            <SubmitButton variant="secondary" size="sm">
              Agregar
            </SubmitButton>
          </ActionForm>
        </Card>
      </div>

      <Card>
        <CardTitle>Historial</CardTitle>
        <ul className="flex flex-col gap-4 mt-3">
          {project.operations.map((op) => (
            <li key={op.id} className="flex items-start justify-between gap-4 border-b border-line pb-4 last:border-0 last:pb-0">
              <div>
                <span className="font-medium text-sm">{op.operationType.name}</span>
                {!op.completed && (
                  <span className="ml-2">
                    <Badge tone="med">Tarea</Badge>
                  </span>
                )}
                {op.notes && <p className="text-sm text-ink-soft mt-1">{op.notes}</p>}
                <p className="text-xs text-ink-faint mt-1">
                  {op.barrel?.number} {op.customerVisible ? "· Visible para el cliente" : ""}
                </p>
              </div>
              <span className="text-xs font-mono text-ink-soft shrink-0">
                {op.date.toLocaleDateString("es-AR")}
              </span>
            </li>
          ))}
          {project.operations.length === 0 && (
            <p className="text-sm text-ink-faint">Todavía no hay operaciones registradas.</p>
          )}
        </ul>
      </Card>
    </div>
  );
}
