import { ActionForm, SubmitButton } from "@/components/ui/ActionForm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/auth-guard";
import { Card, CardTitle } from "@/components/ui/Card";
import { Field, Select } from "@/components/ui/Field";
import { ChaptersEditor, IdentificationBadge, LibraryNav, LibraryStatusSelect, SavedNotice, SourcesEditor, StatusBadge, TextField } from "@/components/library/LibraryForms";
import { saveModel, saveVariant } from "@/lib/actions/barrel-library";
import { LIBRARY_PATH } from "@/lib/barrel-library/paths";

const fmt = (d: Date | null) => (d ? d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" }) : "nunca");

export default async function ModelPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ guardado?: string; toneleria?: string }>;
}) {
  await requireAdminSession();
  const { id } = await params;
  const { guardado, toneleria } = await searchParams;
  const isNew = id === "nuevo";
  const [m, cooperages, families] = await Promise.all([
    isNew
      ? null
      : prisma.barrelModel.findUnique({
          where: { id },
          include: {
            cooperage: { select: { id: true, name: true } },
            family: { select: { id: true, name: true } },
            members: { select: { id: true, name: true, status: true } },
            sources: { orderBy: { createdAt: "asc" } },
            chapters: true,
            variants: { orderBy: { name: "asc" }, include: { sources: { orderBy: { createdAt: "asc" } }, chapters: true, _count: { select: { barrels: true } } } },
            barrels: { orderBy: { number: "asc" }, select: { id: true, number: true, inventoryName: true, identificationStatus: true, barrelVariantId: true } },
          },
        }),
    prisma.cooperage.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.barrelModel.findMany({ where: { kind: "family" }, orderBy: { name: "asc" }, select: { id: true, name: true, cooperageId: true } }),
  ]);
  if (!isNew && !m) notFound();
  const cooperageId = m?.cooperageId ?? toneleria ?? "";

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <LibraryNav current="modelos" />
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-medium">{m ? m.name : "Nuevo modelo"}</h1>
        {m && <StatusBadge status={m.status} />}
        {m && (
          <Link href={`${LIBRARY_PATH}/tonelerias/${m.cooperage.id}`} className="text-sm text-ink-faint hover:text-brass-strong">
            {m.cooperage.name}
          </Link>
        )}
      </div>
      <SavedNotice show={Boolean(guardado)} />
      {m && <p className="text-sm text-ink-soft -mt-3">Última verificación: {fmt(m.verifiedAt)}</p>}

      <Card>
        <CardTitle>Ficha del modelo</CardTitle>
        <ActionForm action={saveModel.bind(null, m?.id ?? null)} className="grid sm:grid-cols-2 gap-4 mt-3">
          <TextField name="name" label="Nombre oficial" value={m?.name} />
          <Field label="Tonelería" htmlFor="cooperageId">
            <Select id="cooperageId" name="cooperageId" defaultValue={cooperageId} required>
              <option value="">—</option>
              {cooperages.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Tipo" htmlFor="kind">
            <Select id="kind" name="kind" defaultValue={m?.kind ?? "model"}>
              <option value="model">Modelo</option>
              <option value="family">Familia / línea comercial</option>
            </Select>
          </Field>
          <Field label="Familia" htmlFor="familyId" hint="Opcional; debe ser de la misma tonelería.">
            <Select id="familyId" name="familyId" defaultValue={m?.familyId ?? ""}>
              <option value="">— Sin familia —</option>
              {families.filter((f) => f.id !== m?.id).map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </Select>
          </Field>
          <TextField name="line" label="Línea / gama" value={m?.line} />
          <TextField name="period" label="Período de comercialización" value={m?.period} />
          <TextField name="oakSpecies" label="Especie de roble" value={m?.oakSpecies} />
          <TextField name="oakOrigin" label="Origen / bosque" value={m?.oakOrigin} />
          <TextField name="grain" label="Grano" value={m?.grain} />
          <TextField name="seasoning" label="Secado" value={m?.seasoning} />
          <TextField name="toast" label="Tostado" value={m?.toast} />
          <TextField name="capacities" label="Capacidades" value={m?.capacities} />
          <TextField name="agingGuidance" label="Crianza recomendada" value={m?.agingGuidance} />
          <TextField name="recommendedVarieties" label="Variedades recomendadas por el fabricante" value={m?.recommendedVarieties} hint="Separadas por coma. Solo las que el fabricante nombra." />
          <div className="sm:col-span-2"><TextField name="recommendedWines" label="Vinos / estilos recomendados" value={m?.recommendedWines} long /></div>
          <div className="sm:col-span-2"><TextField name="sensoryGoals" label="Objetivo enológico declarado" value={m?.sensoryGoals} long /></div>
          <div className="sm:col-span-2"><TextField name="internalNotes" label="Observaciones internas (nunca visibles al cliente)" value={m?.internalNotes} long /></div>
          <Field label="Estado" htmlFor="status">
            <LibraryStatusSelect value={m?.status ?? "draft"} />
          </Field>
          <label className="flex items-center gap-2 text-sm self-end pb-2">
            <input type="checkbox" name="markVerified" /> Marcar como verificado hoy
          </label>
          <div className="sm:col-span-2">
            <SubmitButton>Guardar modelo</SubmitButton>
          </div>
        </ActionForm>
      </Card>

      {m && (
        <>
          <ChaptersEditor target={{ kind: "model", id: m.id }} chapters={m.chapters} keys={["wood", "craft", "special", "wine"]} />
          <SourcesEditor target={{ kind: "model", id: m.id }} sources={m.sources} />

          <Card>
            <CardTitle>Variantes</CardTitle>
            <p className="text-xs text-ink-faint mb-2">Madera, tostado u otra especificación particular. Al cliente solo se le muestra con identificación verificada.</p>
            <div className="flex flex-col gap-6">
              {m.variants.map((v) => (
                <div key={v.id} className="border-t border-line pt-4 flex flex-col gap-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium">{v.name}</span>
                    <StatusBadge status={v.status} />
                    <span className="text-xs text-ink-faint">{v._count.barrels} barricas</span>
                  </div>
                  <VariantForm modelId={m.id} variant={v} />
                  <ChaptersEditor target={{ kind: "variant", id: v.id }} chapters={v.chapters} keys={["wood", "craft", "special", "wine"]} />
                  <SourcesEditor target={{ kind: "variant", id: v.id }} sources={v.sources} />
                </div>
              ))}
              <details className="border-t border-line pt-4">
                <summary className="cursor-pointer text-sm text-brass-strong">Agregar variante</summary>
                <div className="mt-3"><VariantForm modelId={m.id} variant={null} /></div>
              </details>
            </div>
          </Card>

          <Card>
            <CardTitle>Barricas físicas vinculadas</CardTitle>
            {m.members.length > 0 && (
              <p className="text-sm text-ink-soft mt-1">Modelos de esta familia: {m.members.map((x) => x.name).join(", ")}</p>
            )}
            <ul className="divide-y divide-line mt-2">
              {m.barrels.map((b) => (
                <li key={b.id} className="py-2 flex gap-3 items-center flex-wrap text-sm">
                  <Link href={`${LIBRARY_PATH}/vista/${b.id}`} className="font-medium hover:text-brass-strong">{b.number}</Link>
                  <span className="text-ink-soft">{b.inventoryName ?? "—"}</span>
                  <IdentificationBadge status={b.identificationStatus} />
                  {b.barrelVariantId && <span className="text-xs text-ink-faint">{m.variants.find((v) => v.id === b.barrelVariantId)?.name}</span>}
                </li>
              ))}
              {m.barrels.length === 0 && <li className="py-2 text-sm text-ink-faint">Ninguna todavía.</li>}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}

function VariantForm({ modelId, variant }: { modelId: string; variant: { id: string; name: string; toastCode: string | null; description: string | null; internalNotes: string | null; status: string } | null }) {
  const p = variant?.id ?? "new";
  return (
    <ActionForm action={saveVariant.bind(null, modelId, variant?.id ?? null)} className="grid sm:grid-cols-2 gap-3">
      <TextField name="name" label="Nombre" value={variant?.name} idPrefix={`v-${p}-`} />
      <TextField name="toastCode" label="Código de tostado (documentado)" value={variant?.toastCode} idPrefix={`v-${p}-`} />
      <div className="sm:col-span-2"><TextField name="description" label="Significado / efecto según el fabricante" value={variant?.description} long idPrefix={`v-${p}-`} /></div>
      <div className="sm:col-span-2"><TextField name="internalNotes" label="Observaciones internas" value={variant?.internalNotes} long idPrefix={`v-${p}-`} /></div>
      <Field label="Estado" htmlFor={`status-${p}`}>
        <LibraryStatusSelect id={`status-${p}`} value={variant?.status ?? "draft"} />
      </Field>
      <div className="self-end">
        <SubmitButton size="sm">{variant ? "Guardar variante" : "Crear variante"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
