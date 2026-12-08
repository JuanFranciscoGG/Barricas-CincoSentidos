import Link from "next/link";
import { notFound } from "next/navigation";
import "@/app/wine/wine.css";
import { prisma } from "@/lib/prisma";
import { requireStaffSession } from "@/lib/auth-guard";
import { productionUseNumber, resolveBarrelStory } from "@/lib/barrel-library/story";
import { KnowYourBarrel } from "@/components/wine/KnowYourBarrel";
import { IdentificationBadge, LibraryNav } from "@/components/library/LibraryForms";
import { LIBRARY_PATH } from "@/lib/barrel-library/paths";

/** Staff preview of the "Conocé tu barrica" section exactly as the customer gets it (optionally with drafts). */
export default async function BarrelStoryPreview({
  params,
  searchParams,
}: {
  params: Promise<{ barrelId: string }>;
  searchParams: Promise<{ borradores?: string }>;
}) {
  await requireStaffSession();
  const { barrelId } = await params;
  const { borradores } = await searchParams;
  const includeDrafts = borradores === "1";

  const barrel = await prisma.barrel.findUnique({
    where: { id: barrelId },
    select: { id: true, number: true, inventoryName: true, identificationStatus: true, project: { select: { id: true, variety: true, vintage: true, startDate: true, agingEndDate: true, bottling: { select: { id: true }, take: 1 } } } },
  });
  if (!barrel) notFound();
  const p = barrel.project;
  const until = p.agingEndDate ?? new Date();
  const story = await resolveBarrelStory(
    barrel.id,
    {
      variety: p.variety,
      vintage: p.vintage,
      daysAging: p.startDate ? Math.floor((until.getTime() - p.startDate.getTime()) / 86_400_000) : null,
      agingEnded: Boolean(p.agingEndDate),
      bottled: p.bottling.length > 0,
      useNumber: await productionUseNumber(barrel.id, p.id),
    },
    { includeDrafts }
  );

  return (
    <div className="flex flex-col gap-4">
      <LibraryNav current="barricas" />
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-2xl font-medium">Vista del cliente · {barrel.number}</h1>
        <IdentificationBadge status={barrel.identificationStatus} />
        <span className="text-sm text-ink-soft">{barrel.inventoryName ?? "sin denominación"}</span>
        <Link href={`${LIBRARY_PATH}/vista/${barrel.id}${includeDrafts ? "" : "?borradores=1"}`} className="text-sm text-brass-strong hover:underline ml-auto">
          {includeDrafts ? "Ver solo lo publicado" : "Incluir borradores"}
        </Link>
      </div>
      {includeDrafts && <p className="text-sm text-sev-med">Incluye borradores: el cliente no ve este contenido hasta publicarlo.</p>}
      <div className="cs-scope border border-line">
        {story ? (
          <KnowYourBarrel story={story} barrelNumber={barrel.number} />
        ) : (
          <p className="cs-wrap" style={{ padding: "40px 20px" }}>
            Esta barrica no muestra la sección «Conocé tu barrica»: falta identificarla (o la identificación está pendiente) o su tonelería no está publicada.
          </p>
        )}
      </div>
    </div>
  );
}
