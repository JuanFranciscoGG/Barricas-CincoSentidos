import { ActionForm, SubmitButton } from "@/components/ui/ActionForm";
import { prisma } from "@/lib/prisma";
import { listRegionOptions } from "@/lib/regions";
import { listVarietyOptions } from "@/lib/varieties";
import { listBarrelModelOptions } from "@/lib/barrel-models";
import { createProject } from "@/lib/actions/projects";
import { Field, Input, Select } from "@/components/ui/Field";
import { VarietySelect } from "@/components/project/VarietySelect";
import { CustomerOwnerFields } from "@/components/project/CustomerOwnerFields";

/**
 * The one «Nueva barrica» form, used from Barricas (customer picked here) and
 * from a customer's page (customer fixed). Keep both entry points on this
 * component so they never diverge.
 */
export async function NewBarrelForm({ isAdmin, customerId }: { isAdmin: boolean; customerId?: string }) {
  const [customers, owners, regions, varieties, models] = await Promise.all([
    prisma.customer.findMany({ where: customerId ? { id: customerId } : undefined, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } }),
    isAdmin ? prisma.owner.findMany({ where: { status: "active" }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } }) : Promise.resolve([]),
    listRegionOptions(),
    listVarietyOptions(),
    listBarrelModelOptions(),
  ]);
  const cooperages = [...new Set(models.map((m) => m.cooperage))];
  return (
    <ActionForm action={createProject} className="flex flex-col gap-3">
      <CustomerOwnerFields customers={customers} owners={owners} withOwner={isAdmin} fixedCustomerId={customerId} />
      <Field label="Nombre del vino" htmlFor="name">
        <Input id="name" name="name" placeholder="Ej. El Malbec Demo" required />
      </Field>
      <Field label="Variedad" htmlFor="varietyKnowledgeKey">
        <VarietySelect id="varietyKnowledgeKey" varieties={varieties} />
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
      <Field label="Modelo de barrica" htmlFor="barrelModelId" hint="De la biblioteca «Conocé tu barrica». Con el modelo, la página del cliente muestra su tonelería, roble y tostado.">
        <Select id="barrelModelId" name="barrelModelId" defaultValue="">
          <option value="">Todavía no lo sé</option>
          {cooperages.map((c) => (
            <optgroup key={c} label={c}>
              {models.filter((m) => m.cooperage === c).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}{m.draft ? " (borrador)" : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      <Field label="Añada" htmlFor="vintage">
        <Input id="vintage" name="vintage" type="number" placeholder="2026" />
      </Field>
      <Field label="Número de barrica" htmlFor="barrelNumber">
        <Input id="barrelNumber" name="barrelNumber" placeholder="CS-025" required />
      </Field>
      <SubmitButton className="mt-1 self-start">
        Crear barrica
      </SubmitButton>
    </ActionForm>
  );
}
