import { ActionForm, SubmitButton } from "@/components/ui/ActionForm";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/auth-guard";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { IdentificationBadge, LibraryNav, SavedNotice } from "@/components/library/LibraryForms";
import { reidentifyAllBarrels, saveBarrelInventory, setBarrelIdentification } from "@/lib/actions/barrel-library";
import { LIBRARY_PATH } from "@/lib/barrel-library/paths";
import { IDENTIFICATION_STATUS_LABELS, isIdentificationStatus } from "@/lib/barrel-library/status";
import { barrelPath } from "@/lib/admin-routes";

/**
 * Physical barrels and their link to the library. The original inventory
 * designation is entered here and kept verbatim; identification runs on save.
 * No barrel is ever created from this page.
 */
export default async function LibraryBarrelsPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; guardado?: string; reidentificadas?: string }>;
}) {
  await requireAdminSession();
  const { estado, guardado, reidentificadas } = await searchParams;
  const filter = estado && isIdentificationStatus(estado) ? estado : null;

  const [barrels, cooperages, models, variants] = await Promise.all([
    prisma.barrel.findMany({
      where: filter ? { identificationStatus: filter } : undefined,
      orderBy: { number: "asc" },
      select: {
        id: true,
        number: true,
        inventoryName: true,
        manufactureYear: true,
        manufactureYearConfirmed: true,
        identificationStatus: true,
        identificationSource: true,
        identificationNote: true,
        cooperageId: true,
        barrelModelId: true,
        barrelVariantId: true,
        cooperage: { select: { name: true } },
        barrelModel: { select: { name: true } },
        barrelVariant: { select: { name: true } },
        _count: { select: { ownerships: { where: { endedAt: null } } } },
      },
    }),
    prisma.cooperage.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.barrelModel.findMany({ orderBy: [{ cooperage: { name: "asc" } }, { name: "asc" }], select: { id: true, name: true, cooperage: { select: { name: true } } } }),
    prisma.barrelModelVariant.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, model: { select: { name: true } } } }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <LibraryNav current="barricas" />
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-medium">Barricas físicas</h1>
          <p className="text-sm text-ink-soft mt-1 max-w-3xl">
            Cargá la denominación tal como figura en el inventario; el sistema la identifica con las equivalencias aprobadas. El año del inventario es solo un candidato: el cliente lo ve únicamente cuando lo confirmás (grabado, factura o etiqueta). Una identificación manual no se pisa con las automáticas.
          </p>
        </div>
        <form action={reidentifyAllBarrels}>
          <Button type="submit" variant="secondary" size="sm">Re-identificar automáticas</Button>
        </form>
      </div>
      <SavedNotice show={Boolean(guardado)} />
      {reidentificadas && <p className="text-sm text-ink-soft">Se re-identificaron {reidentificadas} barricas.</p>}

      <div className="flex gap-2 flex-wrap">
        <a href={`${LIBRARY_PATH}/barricas`} className={`border px-3 py-1.5 text-sm ${!filter ? "border-ink" : "border-line"}`}>Todas</a>
        {Object.entries(IDENTIFICATION_STATUS_LABELS).map(([k, l]) => (
          <a key={k} href={`${LIBRARY_PATH}/barricas?estado=${k}`} className={`border px-3 py-1.5 text-sm ${filter === k ? "border-ink" : "border-line"}`}>{l}</a>
        ))}
      </div>

      <Card className="p-0">
        <ul className="divide-y divide-line">
          {barrels.map((b) => (
            <li key={b.id} id={`barrica-${b.id}`} className="px-5 py-4 flex flex-col gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <Link href={barrelPath(b.id)} className="font-medium hover:text-brass-strong">{b.number}</Link>
                <IdentificationBadge status={b.identificationStatus} />
                <span className="text-xs text-ink-faint">{b.identificationSource === "manual" ? "manual" : "automática"}</span>
                {b._count.ownerships > 1 && <span className="text-xs text-ink-faint">{b._count.ownerships} clientes</span>}
                <Link href={`${LIBRARY_PATH}/vista/${b.id}`} className="text-sm text-brass-strong hover:underline ml-auto">Vista del cliente</Link>
              </div>
              <div className="text-sm">
                {[b.cooperage?.name, b.barrelModel?.name, b.barrelVariant?.name].filter(Boolean).join(" › ") || <span className="text-ink-faint">Sin vincular</span>}
                {b.manufactureYear && (
                  <span className="text-ink-soft"> · {b.manufactureYear} {b.manufactureYearConfirmed ? "(confirmado)" : "(candidato del inventario)"}</span>
                )}
              </div>
              {b.identificationNote && <div className="text-xs text-ink-faint">{b.identificationNote}</div>}

              <ActionForm action={saveBarrelInventory.bind(null, b.id)} className="grid sm:grid-cols-[1fr_120px_auto_auto] gap-3 items-end">
                <Field label="Denominación de inventario" htmlFor={`inv-${b.id}`}>
                  <Input id={`inv-${b.id}`} name="inventoryName" defaultValue={b.inventoryName ?? ""} placeholder="p. ej. SM PREMIUN 19" />
                </Field>
                <Field label="Año" htmlFor={`year-${b.id}`}>
                  <Input id={`year-${b.id}`} name="manufactureYear" inputMode="numeric" defaultValue={b.manufactureYear ?? ""} />
                </Field>
                <label className="flex items-center gap-2 text-sm pb-2">
                  <input type="checkbox" name="manufactureYearConfirmed" defaultChecked={b.manufactureYearConfirmed} /> Año confirmado
                </label>
                <SubmitButton size="sm">Guardar e identificar</SubmitButton>
              </ActionForm>

              <details>
                <summary className="cursor-pointer text-sm text-brass-strong">Corregir identificación a mano</summary>
                <ActionForm action={setBarrelIdentification.bind(null, b.id)} className="grid sm:grid-cols-2 gap-3 mt-3">
                  <Field label="Tonelería" htmlFor={`c-${b.id}`}>
                    <Select id={`c-${b.id}`} name="cooperageId" defaultValue={b.cooperageId ?? ""}>
                      <option value="">—</option>
                      {cooperages.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Modelo / familia" htmlFor={`m-${b.id}`}>
                    <Select id={`m-${b.id}`} name="modelId" defaultValue={b.barrelModelId ?? ""}>
                      <option value="">—</option>
                      {models.map((m) => <option key={m.id} value={m.id}>{m.cooperage.name} · {m.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Variante" htmlFor={`v-${b.id}`}>
                    <Select id={`v-${b.id}`} name="variantId" defaultValue={b.barrelVariantId ?? ""}>
                      <option value="">—</option>
                      {variants.map((v) => <option key={v.id} value={v.id}>{v.model.name} · {v.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Estado" htmlFor={`s-${b.id}`}>
                    <Select id={`s-${b.id}`} name="status" defaultValue={b.identificationStatus}>
                      {Object.entries(IDENTIFICATION_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </Select>
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="Motivo (interno)" htmlFor={`n-${b.id}`} hint="Ej.: confirmado con el grabado del fondo o con la factura del proveedor.">
                      <Textarea id={`n-${b.id}`} name="note" rows={2} />
                    </Field>
                  </div>
                  <div className="sm:col-span-2 flex gap-2 flex-wrap">
                    <SubmitButton size="sm" name="mode" value="manual">Guardar como manual</SubmitButton>
                    <SubmitButton size="sm" variant="ghost" name="mode" value="auto">Volver a automática</SubmitButton>
                  </div>
                </ActionForm>
              </details>
            </li>
          ))}
          {barrels.length === 0 && <li className="px-5 py-6 text-sm text-ink-faint">No hay barricas en este estado.</li>}
        </ul>
      </Card>
    </div>
  );
}
