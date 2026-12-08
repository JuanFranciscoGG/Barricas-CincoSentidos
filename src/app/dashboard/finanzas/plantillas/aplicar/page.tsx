import { prisma } from "@/lib/prisma";
import { requireFinance } from "@/lib/finance/guard";
import { loadEntryContext, loadExistingCharges } from "@/lib/finance/queries";
import { todayInArgentina } from "@/lib/finance/compute";
import { decimalToMilli } from "@/lib/finance/money";
import { SectionTitle } from "@/components/finance/ui";
import { TemplateApply } from "@/components/finance/TemplateApply";

export default async function ApplyTemplatePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireFinance("charge");
  const sp = await searchParams;
  const [ctx, existing, templates] = await Promise.all([
    loadEntryContext(),
    loadExistingCharges(),
    prisma.finTemplate.findMany({ where: { active: true }, orderBy: { name: "asc" }, include: { items: { orderBy: { sortOrder: "asc" } } } }),
  ]);
  return (
    <div className="flex flex-col gap-5">
      <SectionTitle>Aplicar plantilla</SectionTitle>
      <TemplateApply
        ctx={ctx}
        existing={existing}
        today={todayInArgentina()}
        initial={{ templateId: sp.plantilla, barrelId: sp.barrica }}
        templates={templates.map((t) => ({
          id: t.id,
          name: t.name,
          appliesTo: t.appliesTo,
          items: t.items.map((i) => ({ conceptId: i.conceptId, qtyMilli: i.quantity === null ? null : decimalToMilli(i.quantity.toString()), included: i.included, installments: i.installments, installmentPercents: i.installmentPercents, installmentIntervalMonths: i.installmentIntervalMonths, dueOffsetDays: i.dueOffsetDays, estimated: i.estimated, note: i.note })),
        }))}
      />
    </div>
  );
}
