import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { Card } from "@/components/ui/Card";
import { NewBarrelForm } from "@/components/project/NewBarrelForm";
import { CopyButton } from "@/components/CopyButton";
import { publicWineUrl } from "@/lib/url";
import { Button } from "@/components/ui/Button";
import { requireStaffSession } from "@/lib/auth-guard";
import { SearchBox, matchesQuery } from "@/components/ui/SearchBox";
import { PinReveal } from "@/components/owners/PinReveal";
import { PROJECT_STATUS_LABELS, type ProjectStatus } from "@/lib/enums";

/**
 * The single admin entry point for barrels (it replaced the old Proyectos
 * section): every barrel with its current owners, permanent public URL (what the NFC
 * tag is programmed with) and the actions to manage it. See src/app/wine/[token]
 * for what opens on the other end — the PIN screen.
 */
export default async function BarrelsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim();
  const isAdmin = (await requireStaffSession()).role === "owner_admin";
  const allProjects = await prisma.wineProject.findMany({
    // One row per barrel's CURRENT wine (plus projects without a barrel). Previous
    // wines are reached from their barrel's page, under "Vinos de esta barrica".
    where: { OR: [{ barrels: { some: {} } }, { barrelId: null }] },
    include: {
      barrels: {
        orderBy: { createdAt: "asc" },
        include: { ownerships: { where: { endedAt: null }, orderBy: { startedAt: "asc" }, include: { owner: { select: { id: true, name: true } } } } },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  // Search by barrel number, owner or wine name.
  const projects = allProjects.filter((p) =>
    matchesQuery(q, p.name, ...p.barrels.flatMap((b) => [b.number, ...b.ownerships.map((x) => x.owner.name)])),
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-medium">Barricas</h1>
        <p className="text-sm text-ink-soft mt-1">
          La URL de cada barrica — la misma que se graba en la etiqueta NFC de la duela. Quien la abre ve la
          pantalla del PIN; solo con el PIN de la barrica entra a su página.
        </p>
      </div>

      <details className="group">
        <summary className="cursor-pointer text-[0.7rem] uppercase tracking-[0.16em] text-ink-soft hover:text-brass-strong underline underline-offset-4 font-[family-name:var(--font-archivo)] w-fit">
          Nueva barrica
        </summary>
        <Card className="mt-3 max-w-lg">
          <NewBarrelForm isAdmin={isAdmin} />
        </Card>
      </details>

      <SearchBox action="/dashboard/barrels" q={q} placeholder="Buscar barrica o cliente — ej. CS-024" />

      <Card className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
                <th className="px-3 py-3 font-medium">Barrica</th>
                <th className="px-3 py-3 font-medium">Clientes</th>
                <th className="px-3 py-3 font-medium">URL</th>
                {isAdmin && <th className="px-3 py-3 font-medium">PIN</th>}
                <th className="px-3 py-3 font-medium text-right">Editar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {projects.map((p) => {
                const barrel = p.barrels[0];
                // The NFC/QR link belongs to the barrel (same link for every wine made in it).
                const url = publicWineUrl(barrel?.publicToken ?? p.publicToken);
                // A barrel can have several current owners (co-owners).
                const owners = barrel?.ownerships.map((x) => x.owner) ?? [];
                return (
                  <tr key={p.id} className="align-top">
                    <td className="px-3 py-4">
                      <span className="font-mono text-brass-strong font-semibold">
                        {barrel?.number ?? "—"}
                      </span>
                      <span className="block text-xs text-ink-faint mt-0.5">
                        {p.variety} {p.vintage ?? ""} · {PROJECT_STATUS_LABELS[p.status as ProjectStatus]}
                      </span>
                    </td>
                    <td className="px-3 py-4">
                      {owners.length === 0 ? (
                        <span className="text-ink-faint">Sin clientes</span>
                      ) : (
                        <span className="flex flex-col gap-0.5">
                          {owners.map((o) =>
                            isAdmin ? (
                              <Link key={o.id} href={`/dashboard/owners/${o.id}`} className="font-medium hover:text-brass-strong">
                                {o.name}
                              </Link>
                            ) : (
                              <span key={o.id} className="font-medium">{o.name}</span>
                            ),
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-4">
                      <div className="flex items-center gap-2">
                        <span className="block min-w-0 max-w-[8rem] lg:max-w-[14rem] xl:max-w-[24rem] font-mono text-xs text-ink-soft truncate" title={url}>{url}</span>
                        <CopyButton text={url} label="Copiar URL" copiedLabel="URL copiada" iconOnly />
                      </div>
                    </td>
                    {isAdmin && (
                      <td className="px-3 py-4 whitespace-nowrap">
                        {barrel?.pinHash ? (
                          <PinReveal barrelId={barrel.id} />
                        ) : barrel ? (
                          <Link href={`/dashboard/barrels/${barrel.id}/pin`} className="text-xs text-sev-med underline underline-offset-2">
                            Sin PIN · configurar
                          </Link>
                        ) : (
                          <span className="text-xs text-ink-faint">—</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-4 text-right">
                      {barrel ? (
                        <Link href={`/dashboard/barrels/${barrel.id}`}>
                          <Button variant="secondary" size="sm">Editar</Button>
                        </Link>
                      ) : (
                        <span className="text-xs text-ink-faint">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {projects.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} className="px-3 py-6 text-sm text-ink-faint">
                    {q ? `Ninguna barrica coincide con «${q}».` : "Todavía no hay barricas cargadas."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
