import { ActionForm, SubmitButton } from "@/components/ui/ActionForm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/auth-guard";
import { Card, CardTitle } from "@/components/ui/Card";
import { ChaptersEditor, LibraryNav, LibraryStatusSelect, SavedNotice, SourcesEditor, StatusBadge, TextField } from "@/components/library/LibraryForms";
import { Field } from "@/components/ui/Field";
import { saveCooperage } from "@/lib/actions/barrel-library";
import { LIBRARY_PATH } from "@/lib/barrel-library/paths";

const fmt = (d: Date | null) => (d ? d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" }) : "nunca");

export default async function CooperagePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ guardado?: string }> }) {
  await requireAdminSession();
  const { id } = await params;
  const { guardado } = await searchParams;
  const isNew = id === "nueva";
  const c = isNew
    ? null
    : await prisma.cooperage.findUnique({
        where: { id },
        include: {
          sources: { orderBy: { createdAt: "asc" } },
          chapters: true,
          models: { orderBy: { name: "asc" }, select: { id: true, name: true, kind: true, status: true } },
          barrels: { select: { id: true, number: true, inventoryName: true }, orderBy: { number: "asc" } },
        },
      });
  if (!isNew && !c) notFound();

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <LibraryNav current="tonelerias" />
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-medium">{c?.name ?? "Nueva tonelería"}</h1>
        {c && <StatusBadge status={c.status} />}
      </div>
      <SavedNotice show={Boolean(guardado)} />
      {c && <p className="text-sm text-ink-soft -mt-3">Última verificación: {fmt(c.verifiedAt)}</p>}

      <Card>
        <CardTitle>Ficha institucional</CardTitle>
        <ActionForm action={saveCooperage.bind(null, c?.id ?? null)} className="grid sm:grid-cols-2 gap-4 mt-3">
          <TextField name="name" label="Nombre comercial oficial" value={c?.name} />
          <TextField name="legalName" label="Razón social" value={c?.legalName} />
          <TextField name="country" label="País" value={c?.country} />
          <TextField name="location" label="Sede / lugar de fabricación" value={c?.location} />
          <TextField name="foundedYear" label="Año de fundación" value={c?.foundedYear} hint="Solo si está documentado." />
          <TextField name="website" label="Sitio oficial (https)" value={c?.website} />
          <div className="sm:col-span-2"><TextField name="foundedNote" label="Nota sobre la fundación" value={c?.foundedNote} long /></div>
          <div className="sm:col-span-2"><TextField name="productionSites" label="Otros sitios de producción" value={c?.productionSites} long /></div>
          <div className="sm:col-span-2"><TextField name="woodSourcing" label="Procedencia de la madera" value={c?.woodSourcing} long /></div>
          <div className="sm:col-span-2"><TextField name="seasoning" label="Selección y secado" value={c?.seasoning} long /></div>
          <div className="sm:col-span-2"><TextField name="techniques" label="Técnicas de fabricación y tostado" value={c?.techniques} long /></div>
          <div className="sm:col-span-2"><TextField name="innovations" label="Innovaciones y distintivos" value={c?.innovations} long /></div>
          <div className="sm:col-span-2">
            <TextField
              name="matchTokens"
              label="Nombres inequívocos en el inventario"
              value={c?.matchTokens}
              hint="Separados por coma, p. ej. «NADALIE». No uses abreviaturas ambiguas como «SM»: esas se resuelven con equivalencias aprobadas."
            />
          </div>
          <div className="sm:col-span-2"><TextField name="internalNotes" label="Observaciones internas (nunca visibles al cliente)" value={c?.internalNotes} long /></div>
          <Field label="Estado" htmlFor="status">
            <LibraryStatusSelect value={c?.status ?? "draft"} />
          </Field>
          <label className="flex items-center gap-2 text-sm self-end pb-2">
            <input type="checkbox" name="markVerified" /> Marcar como verificada hoy
          </label>
          <div className="sm:col-span-2">
            <SubmitButton>Guardar tonelería</SubmitButton>
          </div>
        </ActionForm>
      </Card>

      {c && (
        <>
          <ChaptersEditor target={{ kind: "cooperage", id: c.id }} chapters={c.chapters} keys={["origin", "wood", "craft"]} />
          <SourcesEditor target={{ kind: "cooperage", id: c.id }} sources={c.sources} />
          <Card>
            <CardTitle>Modelos y barricas</CardTitle>
            <ul className="text-sm mt-2 flex flex-col gap-1">
              {c.models.map((m) => (
                <li key={m.id}>
                  <Link href={`${LIBRARY_PATH}/modelos/${m.id}`} className="hover:text-brass-strong">{m.name}</Link>
                  {m.kind === "family" && <span className="text-ink-faint"> (familia)</span>} <StatusBadge status={m.status} />
                </li>
              ))}
              {c.models.length === 0 && <li className="text-ink-faint">Sin modelos documentados.</li>}
            </ul>
            <p className="text-sm text-ink-soft mt-4">
              Barricas físicas vinculadas: {c.barrels.length === 0 ? "ninguna" : c.barrels.map((b) => `${b.number}${b.inventoryName ? ` (${b.inventoryName})` : ""}`).join(", ")}
            </p>
          </Card>
        </>
      )}
    </div>
  );
}
