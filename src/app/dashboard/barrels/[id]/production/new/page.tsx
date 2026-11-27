import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/auth-guard";
import { listRegionOptions } from "@/lib/regions";
import { barrelPath } from "@/lib/admin-routes";
import { toDateInputValue } from "@/lib/dates";
import { wineLabel } from "@/lib/productions";
import { Card, CardTitle } from "@/components/ui/Card";
import { NewProductionForm } from "@/components/project/NewProductionForm";
import { startNewProductionAction } from "@/lib/actions/productions";

/** Start the next wine in this barrel (Dirección only). */
export default async function NewProductionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminSession();
  const { id: barrelId } = await params;
  const barrel = await prisma.barrel.findUnique({ where: { id: barrelId }, include: { project: { include: { customer: true } } } });
  if (!barrel) notFound();
  const current = barrel.project;
  const base = barrelPath(barrelId);

  const [regions, varieties] = await Promise.all([
    listRegionOptions(),
    prisma.knowledgeEntry.findMany({ where: { topic: { key: "variety" }, status: "published" }, orderBy: { title: "asc" } }),
  ]);
  const currentLabel = `${current.name} (${wineLabel(current)})`;

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <div>
        <Link href={base} className="text-sm text-ink-faint hover:text-brass-strong">
          ← <span className="font-mono">{barrel.number}</span> · {current.name}
        </Link>
        <h1 className="text-2xl font-medium mt-1">Iniciar nueva producción</h1>
        <p className="text-sm text-ink-soft mt-1">
          {current.customer.name} · Barrica <span className="font-mono">{barrel.number}</span>. Se crea un vino nuevo en la misma
          barrica: no hace falta volver a cargar la barrica, el cliente, los dueños, el PIN ni la tarjeta NFC. El vino actual pasa
          al historial con toda su información.
        </p>
      </div>
      <Card>
        <CardTitle>Nuevo vino</CardTitle>
        <div className="mt-3">
          <NewProductionForm
            action={startNewProductionAction.bind(null, barrelId)}
            currentProjectId={current.id}
            currentLabel={currentLabel}
            needsAgingEnd={!current.agingEndDate}
            today={toDateInputValue(new Date())}
            regions={regions}
            varieties={varieties.map((v) => ({ key: v.key, title: v.title }))}
          />
        </div>
      </Card>
    </div>
  );
}
