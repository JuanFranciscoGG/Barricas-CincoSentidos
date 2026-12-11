import { ActionForm, SubmitButton } from "@/components/ui/ActionForm";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/auth-guard";
import { Card, CardTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { IdentificationBadge, LibraryNav, SavedNotice } from "@/components/library/LibraryForms";
import { saveAlias } from "@/lib/actions/barrel-library";
import { previewIdentification } from "@/lib/barrel-library/identify";
import { splitDesignation } from "@/lib/barrel-library/match";
import { LIBRARY_PATH } from "@/lib/barrel-library/paths";
import { IDENTIFICATION_STATUS_LABELS, isIdentificationStatus } from "@/lib/barrel-library/status";

type Option = { id: string; label: string };

export default async function AliasesPage({ searchParams }: { searchParams: Promise<{ estado?: string; guardado?: string; probar?: string }> }) {
  await requireAdminSession();
  const { estado, guardado, probar } = await searchParams;
  const filter = estado && isIdentificationStatus(estado) ? estado : null;

  const [aliases, cooperages, models, variants, barrels] = await Promise.all([
    prisma.barrelAlias.findMany({
      where: filter ? { status: filter } : undefined,
      orderBy: [{ status: "asc" }, { labelKey: "asc" }],
      include: { cooperage: { select: { name: true } }, model: { select: { name: true } }, variant: { select: { name: true } } },
    }),
    prisma.cooperage.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.barrelModel.findMany({ orderBy: [{ cooperage: { name: "asc" } }, { name: "asc" }], select: { id: true, name: true, kind: true, cooperage: { select: { name: true } } } }),
    prisma.barrelModelVariant.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, model: { select: { name: true } } } }),
    prisma.barrel.findMany({ where: { inventoryName: { not: null } }, select: { inventoryName: true } }),
  ]);
  const usage = new Map<string, number>();
  for (const b of barrels) {
    const k = splitDesignation(b.inventoryName ?? "").labelKey;
    usage.set(k, (usage.get(k) ?? 0) + 1);
  }
  const coopOpts: Option[] = cooperages.map((c) => ({ id: c.id, label: c.name }));
  const modelOpts: Option[] = models.map((m) => ({ id: m.id, label: `${m.cooperage.name} · ${m.name}${m.kind === "family" ? " (familia)" : ""}` }));
  const variantOpts: Option[] = variants.map((v) => ({ id: v.id, label: `${v.model.name} · ${v.name}` }));
  const test = probar?.trim() ? await previewIdentification(probar) : null;

  return (
    <div className="flex flex-col gap-6">
      <LibraryNav current="equivalencias" />
      <div>
        <h1 className="text-2xl font-medium">Equivalencias del inventario</h1>
        <p className="text-sm text-ink-soft mt-1 max-w-3xl">
          Cada denominación interna (sin el año) se vincula una sola vez con su tonelería, modelo y variante. Al aprobarla se aplica sola a todas las barricas con esa denominación y a las futuras importaciones. Las coincidencias por parecido solo se sugieren: nunca se asignan solas.
        </p>
      </div>
      <SavedNotice show={Boolean(guardado)} />

      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardTitle>Probar una denominación</CardTitle>
          <form action={`${LIBRARY_PATH}/equivalencias`} className="flex gap-2 mt-2">
            <Input name="probar" defaultValue={probar ?? ""} placeholder="p. ej. SM PREMIUN 19" aria-label="Denominación a probar" />
            <Button type="submit" variant="secondary">Probar</Button>
          </form>
          {test && (
            <div className="text-sm mt-3 flex flex-col gap-1">
              <div>Clave: <code>{test.labelKey || "—"}</code> · Año candidato: {test.year ?? "ninguno"}</div>
              <div className="flex items-center gap-2"><IdentificationBadge status={test.status} /> <span className="text-ink-soft">{test.reason}</span></div>
              {test.suggestions.length > 0 && <div className="text-ink-soft">Sugerencias: {test.suggestions.map((s) => `${s.labelKey} (${Math.round(s.score * 100)} %)`).join(" · ")}</div>}
            </div>
          )}
        </Card>
        <Card>
          <CardTitle>Nueva equivalencia</CardTitle>
          <AliasForm aliasId={null} coopOpts={coopOpts} modelOpts={modelOpts} variantOpts={variantOpts} withDesignation />
        </Card>
      </div>

      <div className="flex gap-2 flex-wrap">
        <a href={`${LIBRARY_PATH}/equivalencias`} className={`border px-3 py-1.5 text-sm ${!filter ? "border-ink" : "border-line"}`}>Todas</a>
        {Object.entries(IDENTIFICATION_STATUS_LABELS).map(([k, l]) => (
          <a key={k} href={`${LIBRARY_PATH}/equivalencias?estado=${k}`} className={`border px-3 py-1.5 text-sm ${filter === k ? "border-ink" : "border-line"}`}>{l}</a>
        ))}
      </div>

      <Card className="p-0">
        <ul className="divide-y divide-line">
          {aliases.map((a) => (
            <li key={a.id} id={`alias-${a.id}`} className="px-5 py-4 flex flex-col gap-2">
              <div className="flex items-center gap-3 flex-wrap">
                <code className="font-medium">{a.labelKey}</code>
                <IdentificationBadge status={a.status} />
                <span className="text-xs text-ink-faint">{usage.get(a.labelKey) ?? 0} barricas cargadas</span>
              </div>
              {a.example && <div className="text-xs text-ink-faint">Original: {a.example}</div>}
              <div className="text-sm">
                {[a.cooperage?.name, a.model?.name, a.variant?.name].filter(Boolean).join(" › ") || <span className="text-ink-faint">Sin vincular</span>}
              </div>
              {a.codesNote && <div className="text-sm text-ink-soft">Códigos: {a.codesNote}</div>}
              {a.internalNotes && <div className="text-sm text-sev-med">Nota interna: {a.internalNotes}</div>}
              <details>
                <summary className="cursor-pointer text-sm text-brass-strong">Revisar / corregir</summary>
                <div className="mt-3">
                  <AliasForm aliasId={a.id} alias={a} coopOpts={coopOpts} modelOpts={modelOpts} variantOpts={variantOpts} />
                </div>
              </details>
            </li>
          ))}
          {aliases.length === 0 && <li className="px-5 py-6 text-sm text-ink-faint">No hay equivalencias en este estado.</li>}
        </ul>
      </Card>
    </div>
  );
}

function AliasForm({
  aliasId,
  alias,
  coopOpts,
  modelOpts,
  variantOpts,
  withDesignation,
}: {
  aliasId: string | null;
  alias?: { cooperageId: string | null; modelId: string | null; variantId: string | null; status: string; codesNote: string | null; internalNotes: string | null };
  coopOpts: Option[];
  modelOpts: Option[];
  variantOpts: Option[];
  withDesignation?: boolean;
}) {
  const p = aliasId ?? "new";
  const sel = (name: string, label: string, opts: Option[], value: string | null | undefined) => (
    <Field label={label} htmlFor={`${name}-${p}`}>
      <Select id={`${name}-${p}`} name={name} defaultValue={value ?? ""}>
        <option value="">—</option>
        {opts.map((o) => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </Select>
    </Field>
  );
  return (
    <ActionForm action={saveAlias.bind(null, aliasId)} className="grid sm:grid-cols-2 gap-3">
      {withDesignation && (
        <div className="sm:col-span-2">
          <Field label="Denominación como figura en el inventario" htmlFor={`designation-${p}`}>
            <Input id={`designation-${p}`} name="designation" required />
          </Field>
        </div>
      )}
      {sel("cooperageId", "Tonelería", coopOpts, alias?.cooperageId)}
      {sel("modelId", "Modelo / familia", modelOpts, alias?.modelId)}
      {sel("variantId", "Variante", variantOpts, alias?.variantId)}
      <Field label="Estado" htmlFor={`status-${p}`}>
        <Select id={`status-${p}`} name="status" defaultValue={alias?.status ?? "pending"}>
          {Object.entries(IDENTIFICATION_STATUS_LABELS).map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </Select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Interpretación documentada de los códigos" htmlFor={`codes-${p}`}>
          <Textarea id={`codes-${p}`} name="codesNote" rows={2} defaultValue={alias?.codesNote ?? ""} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Observaciones internas" htmlFor={`notes-${p}`}>
          <Textarea id={`notes-${p}`} name="internalNotes" rows={2} defaultValue={alias?.internalNotes ?? ""} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <SubmitButton size="sm">{aliasId ? "Guardar y aplicar" : "Crear equivalencia"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
