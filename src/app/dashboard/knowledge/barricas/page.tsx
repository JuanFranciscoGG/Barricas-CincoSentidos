import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireStaffSession } from "@/lib/auth-guard";
import { Card, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { LibraryNav, StatusBadge } from "@/components/library/LibraryForms";
import { LIBRARY_PATH } from "@/lib/barrel-library/paths";
import { IDENTIFICATION_STATUS_LABELS, type IdentificationStatus } from "@/lib/barrel-library/status";

const fmt = (d: Date | null) => (d ? d.toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" }) : "—");

/**
 * Biblioteca de barricas: researched cooperages and barrel models shared by every
 * physical barrel linked to them. Staff can browse; only Dirección can edit.
 */
export default async function BarrelLibraryPage() {
  const session = await requireStaffSession();
  const isAdmin = session.role === "owner_admin";

  const [cooperages, models, aliasCounts, barrelCounts] = await Promise.all([
    prisma.cooperage.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { models: true, barrels: true, sources: true } }, chapters: { select: { chapter: true, status: true } } },
    }),
    prisma.barrelModel.findMany({
      orderBy: [{ cooperage: { name: "asc" } }, { kind: "asc" }, { name: "asc" }],
      include: {
        cooperage: { select: { name: true } },
        family: { select: { name: true } },
        _count: { select: { variants: true, barrels: true, sources: true } },
        chapters: { select: { chapter: true, status: true } },
      },
    }),
    prisma.barrelAlias.groupBy({ by: ["status"], _count: true }),
    prisma.barrel.groupBy({ by: ["identificationStatus"], _count: true }),
  ]);
  const variantsCount = await prisma.barrelModelVariant.count();
  const aliasBy = Object.fromEntries(aliasCounts.map((a) => [a.status, a._count]));
  const barrelBy = Object.fromEntries(barrelCounts.map((b) => [b.identificationStatus, b._count]));

  const incomplete: { href: string; label: string; issues: string[] }[] = [];
  for (const c of cooperages) {
    const issues = [
      c._count.sources === 0 && "sin fuentes",
      !c.foundedYear && "año de fundación sin confirmar",
      !c.location && "sin ubicación",
      !c.chapters.some((x) => x.chapter === "origin") && "sin capítulo de origen",
      !c.verifiedAt && "sin fecha de verificación",
    ].filter((x): x is string => Boolean(x));
    if (issues.length) incomplete.push({ href: `${LIBRARY_PATH}/tonelerias/${c.id}`, label: c.name, issues });
  }
  for (const m of models) {
    const issues = [
      m._count.sources === 0 && "sin fuentes",
      !m.chapters.some((x) => x.chapter === "special") && m.kind === "model" && !m.familyId && "sin capítulo «qué la hace especial»",
      m.kind === "model" && !m.oakSpecies && !m.oakOrigin && "madera sin documentar",
      m.kind === "model" && !m.toast && "tostado sin documentar",
    ].filter((x): x is string => Boolean(x));
    if (issues.length) incomplete.push({ href: `${LIBRARY_PATH}/modelos/${m.id}`, label: `${m.cooperage.name} · ${m.name}`, issues });
  }

  const stat = (label: string, value: number | string, href?: string) => (
    <div className="border border-line bg-surface px-4 py-3">
      <div className="text-[0.65rem] uppercase tracking-[0.16em] text-ink-faint font-[family-name:var(--font-archivo)]">{label}</div>
      <div className="text-2xl mt-1">{href ? <Link href={href} className="hover:text-brass-strong">{value}</Link> : value}</div>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <LibraryNav current="inicio" />
      <div>
        <h1 className="text-2xl font-medium">Biblioteca de barricas</h1>
        <p className="text-sm text-ink-soft mt-1 max-w-3xl">
          Tonelerías y modelos de barrica investigados en fuentes oficiales. Cada ficha se escribe una vez y la comparten todas las barricas físicas vinculadas. El cliente ve solo fichas publicadas de barricas verificadas o con identificación parcial; las notas internas y los niveles de confianza nunca se muestran.
          {!isAdmin && " Solo un Administrador puede editar."}
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {stat("Tonelerías", cooperages.length, "#tonelerias")}
        {stat("Modelos y familias", models.length, "#modelos")}
        {stat("Variantes", variantsCount)}
        {stat("Equivalencias pendientes", aliasBy.pending ?? 0, `${LIBRARY_PATH}/equivalencias?estado=pending`)}
      </div>

      <Card>
        <CardTitle>Barricas físicas por estado de identificación</CardTitle>
        <div className="flex gap-2 flex-wrap mt-2">
          {(Object.keys(IDENTIFICATION_STATUS_LABELS) as IdentificationStatus[]).map((s) => (
            <Link key={s} href={`${LIBRARY_PATH}/barricas?estado=${s}`} className="border border-line px-3 py-2 text-sm hover:border-ink">
              {IDENTIFICATION_STATUS_LABELS[s]}: <strong>{barrelBy[s] ?? 0}</strong>
            </Link>
          ))}
        </div>
      </Card>

      <Card id="tonelerias" className="p-0 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 pt-5">
          <CardTitle>Tonelerías</CardTitle>
          {isAdmin && (
            <Link href={`${LIBRARY_PATH}/tonelerias/nueva`} className="text-sm text-brass-strong hover:underline">
              + Nueva tonelería
            </Link>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm mt-3">
            <thead className="text-left text-[0.65rem] uppercase tracking-[0.14em] text-ink-faint">
              <tr>
                <th className="px-5 py-2 font-medium">Tonelería</th>
                <th className="px-3 py-2 font-medium">Origen</th>
                <th className="px-3 py-2 font-medium">Modelos</th>
                <th className="px-3 py-2 font-medium">Barricas</th>
                <th className="px-3 py-2 font-medium">Verificada</th>
                <th className="px-5 py-2 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {cooperages.map((c) => (
                <tr key={c.id}>
                  <td className="px-5 py-3">
                    <Link href={`${LIBRARY_PATH}/tonelerias/${c.id}`} className="font-medium hover:text-brass-strong">
                      {c.name}
                    </Link>
                  </td>
                  <td className="px-3 py-3 text-ink-soft">{c.location ?? c.country ?? "—"}</td>
                  <td className="px-3 py-3">{c._count.models}</td>
                  <td className="px-3 py-3">{c._count.barrels}</td>
                  <td className="px-3 py-3 text-ink-soft whitespace-nowrap">{fmt(c.verifiedAt)}</td>
                  <td className="px-5 py-3"><StatusBadge status={c.status} /></td>
                </tr>
              ))}
              {cooperages.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-4 text-ink-faint">
                    Todavía no hay tonelerías. Cargá la investigación con <code>npm run db:library</code>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card id="modelos" className="p-0 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 pt-5">
          <CardTitle>Modelos, familias y variantes</CardTitle>
          {isAdmin && (
            <Link href={`${LIBRARY_PATH}/modelos/nuevo`} className="text-sm text-brass-strong hover:underline">
              + Nuevo modelo
            </Link>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm mt-3">
            <thead className="text-left text-[0.65rem] uppercase tracking-[0.14em] text-ink-faint">
              <tr>
                <th className="px-5 py-2 font-medium">Modelo</th>
                <th className="px-3 py-2 font-medium">Tonelería</th>
                <th className="px-3 py-2 font-medium">Variantes</th>
                <th className="px-3 py-2 font-medium">Barricas</th>
                <th className="px-3 py-2 font-medium">Verificado</th>
                <th className="px-5 py-2 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {models.map((m) => (
                <tr key={m.id}>
                  <td className="px-5 py-3">
                    <Link href={`${LIBRARY_PATH}/modelos/${m.id}`} className="font-medium hover:text-brass-strong">
                      {m.name}
                    </Link>
                    {m.kind === "family" && <span className="ml-2"><Badge tone="brass">Familia</Badge></span>}
                    {m.family && <span className="block text-xs text-ink-faint">Familia {m.family.name}</span>}
                  </td>
                  <td className="px-3 py-3 text-ink-soft">{m.cooperage.name}</td>
                  <td className="px-3 py-3">{m._count.variants}</td>
                  <td className="px-3 py-3">{m._count.barrels}</td>
                  <td className="px-3 py-3 text-ink-soft whitespace-nowrap">{fmt(m.verifiedAt)}</td>
                  <td className="px-5 py-3"><StatusBadge status={m.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardTitle>Información incompleta</CardTitle>
        <p className="text-xs text-ink-faint mb-2">Datos que faltan confirmar con el proveedor (grabado, factura, etiqueta o ficha técnica original).</p>
        <ul className="divide-y divide-line">
          {incomplete.map((i) => (
            <li key={i.href} className="py-2.5 flex flex-wrap gap-x-3 gap-y-1 items-baseline">
              <Link href={i.href} className="font-medium hover:text-brass-strong">{i.label}</Link>
              <span className="text-sm text-ink-soft">{i.issues.join(" · ")}</span>
            </li>
          ))}
          {incomplete.length === 0 && <li className="py-2.5 text-sm text-ink-faint">Nada pendiente.</li>}
        </ul>
      </Card>
    </div>
  );
}
