import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { agingDuration, listPreviousProductions, resolveBarrelByToken, type PreviousWine } from "@/lib/productions";
import { PreviousWinesSection, type PreviousWineView } from "@/components/wine/PreviousWinesSection";
import { resolveCard, resolveOriginAndVarietyCards, resolveOriginPlace, composeWineLayers, agingBandKeyFor } from "@/lib/knowledge";
import { agingMonths } from "@/lib/aging";
import { getMomentsFeed } from "@/lib/moments";
import { getLatestNote, pickLatest } from "@/lib/barrel-notes";
import { WineHero } from "@/components/wine/WineHero";
import { NowPanel, LatestBand } from "@/components/wine/NowPanel";
import { StorySection } from "@/components/wine/StorySection";
import { EvolutionTimeline, type EvolutionEntry } from "@/components/wine/EvolutionTimeline";
import { BarrelSection, type BarrelFact } from "@/components/wine/BarrelSection";
import { DiscoverSection } from "@/components/wine/DiscoverSection";
import { ExplainedRings } from "@/components/wine/ExplainedRings";
import { barrelWoodKeys } from "@/lib/barrel-library/wood";
import { IntroCurtain } from "@/components/wine/IntroCurtain";
import { OwnerArea } from "@/components/wine/OwnerArea";
import { AccountSection } from "@/components/wine/AccountSection";
import { financeDemoScenarios } from "@/lib/finance/source";
import { BarrelTodayButton } from "@/components/wine/BarrelTodayButton";
import { PinGate } from "@/components/wine/PinGate";
import { SessionGuard } from "@/components/wine/SessionGuard";
import { getBarrelAccess } from "@/lib/owner-session";
import { WineFooter } from "@/components/wine/WineFooter";
import { ChapterMenu, type Chapter } from "@/components/wine/ChapterMenu";
import { resolveCover } from "@/lib/barrel-cover";
import { LightboxProvider } from "@/components/wine/Lightbox";
import { TOAST_LEVEL_LABELS, type ToastLevel } from "@/lib/enums";
import { productionUseNumber, resolveBarrelStory } from "@/lib/barrel-library/story";
import { KnowYourBarrel } from "@/components/wine/KnowYourBarrel";

export const metadata = { robots: { index: false, follow: false } };

const fmtLongDate = (d: Date) => d.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });

/** Customer-facing card of a previous wine: only fields that actually have a value. */
function toPreviousWineView(w: PreviousWine): PreviousWineView {
  const facts: { label: string; value: string | null }[] = [
    { label: "VIÑEDO", value: w.vineyard },
    { label: "ORIGEN", value: w.origin },
    { label: "INICIO DE CRIANZA", value: w.startDate ? fmtLongDate(w.startDate) : null },
    { label: "FIN DE CRIANZA", value: w.agingEndDate ? fmtLongDate(w.agingEndDate) : null },
    { label: "CRIANZA", value: agingDuration(w) },
    { label: "ALCOHOL", value: w.alcohol ? `${String(w.alcohol).replace(".", ",")}%` : null },
    { label: "VOLUMEN INICIAL", value: w.volumeLiters ? `${String(w.volumeLiters).replace(".", ",")} L` : null },
    { label: "EMBOTELLADO", value: w.bottlingDate ? fmtLongDate(w.bottlingDate) : null },
    { label: w.bottleCountEstimated ? "BOTELLAS ESTIMADAS" : "BOTELLAS", value: w.bottleCount ? String(w.bottleCount) : null },
  ];
  return {
    id: w.id,
    label: w.label,
    line: w.summary.line,
    bottled: w.summary.bottled,
    facts: facts.filter((f): f is { label: string; value: string } => Boolean(f.value)),
    closingNote: w.closingNote,
    story: w.story,
    photos: w.photos.map((p) => ({ src: p.url, caption: p.caption })),
  };
}

/**
 * The NFC/QR destination — what actually opens when someone taps the duela.
 * The URL token only says WHICH barrel; it proves nothing. Until the barrel's
 * six-digit PIN has been verified (a valid private session for this barrel,
 * re-checked against the database), the server renders only the PIN screen
 * and nothing about the barrel is queried or sent. Once unlocked it still only
 * surfaces what the winery marked customer-safe — never lab data or internal
 * notes. Reading cookies makes this route dynamic, so it is never statically
 * cached or shared between visitors.
 */
export default async function PublicWinePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  // The token names the BARREL (permanent: the same NFC card across every wine
  // made in it). Everything below describes its CURRENT wine; earlier wines
  // only appear in "Mis vinos de la barrica".
  const barrel = await resolveBarrelByToken(token);
  if (!barrel) notFound();
  const project = barrel.project;

  if (!(await getBarrelAccess(barrel.id))) {
    return <PinGate token={token} cover={resolveCover(barrel.photoUrl)} configured={Boolean(barrel.pinHash) && !barrel.accessRevoked} />;
  }
  // Aging runs until today while the wine is in the barrel, and stops for good
  // on the aging end date once the winery records that the wine left it.
  const agingUntil = project.agingEndDate ?? new Date();
  const agingEnded = Boolean(project.agingEndDate);
  const daysAging = project.startDate
    ? Math.floor((agingUntil.getTime() - project.startDate.getTime()) / 86_400_000)
    : null;
  // Calendar months, so each stage starts on its monthly anniversary.
  const monthsAging = agingMonths(project.startDate, agingUntil);
  // Oak and toast come from the barrel identified in the library; the barrel's manual fields are the fallback.
  const wood = await barrelWoodKeys(barrel.id);
  const estimatedDays = project.estimatedAgingMonths ? project.estimatedAgingMonths * 30 : null;
  const progress = estimatedDays && daysAging ? Math.min(100, Math.round((daysAging / estimatedDays) * 100)) : null;

  const [
    operations,
    moments,
    bottling,
    originPlace,
    varietyCards,
    barrelCard,
    toastCard,
    comparisonCard,
    agingCard,
    wineLayers,
    latestNote,
    previousWines,
  ] = await Promise.all([
    prisma.operation.findMany({
      where: { projectId: project.id, customerVisible: true },
      include: { operationType: true },
      orderBy: { date: "asc" },
    }),
    getMomentsFeed(project.id),
    prisma.bottlingRecord.findFirst({ where: { projectId: project.id }, orderBy: { bottlingDate: "desc" } }),
    resolveOriginPlace(project.originKnowledgeKey, project.varietyKnowledgeKey),
    resolveOriginAndVarietyCards(project.varietyKnowledgeKey, "QUÉ ES ESTE VINO"),
    resolveCard(wood.oakOriginKey, "SU BARRICA"),
    resolveCard(wood.toastLevelKey, "EL TUESTE DE LA BARRICA"),
    resolveCard("french-vs-american-oak", "ROBLE FRANCÉS VS. AMERICANO"),
    resolveCard(agingBandKeyFor(monthsAging), "QUÉ PASA AHORA"),
    composeWineLayers({
      varietyKey: project.varietyKnowledgeKey,
      originKey: project.originKnowledgeKey,
      oakOriginKey: wood.oakOriginKey,
      toastLevelKey: wood.toastLevelKey,
      agingBandKey: agingBandKeyFor(monthsAging),
    }),
    barrel ? getLatestNote(barrel.id) : Promise.resolve(null),
    // Scoped to THIS (unlocked) barrel; its current wine is excluded.
    listPreviousProductions(barrel.id, project.id),
  ]);

  // "Conocé tu barrica": permanent barrel knowledge (published library content
  // only) plus a chapter tied to the CURRENT wine, recomputed on every visit.
  const barrelStory = await resolveBarrelStory(barrel.id, {
    variety: project.variety,
    vintage: project.vintage,
    daysAging,
    agingEnded,
    bottled: Boolean(bottling),
    useNumber: await productionUseNumber(barrel.id, project.id),
  });

  // Per-barrel cover photo; barrels without one keep the approved default.
  const coverImage = resolveCover(barrel?.photoUrl);

  const latestMoment = moments[0] ?? null;
  // Standalone media only — featured operations are already represented in
  // `operations` below, so folding the same moments feed in here again would
  // show each featured operation twice in one timeline.
  const standaloneMoments = moments.filter((m) => m.id.startsWith("media-"));

  const hasStory = Boolean(project.story?.visible && project.story.text);
  // Bought but not filled yet: the page still opens on its hero, saying so.
  const planning = project.status === "planning" && !project.startDate;
  const hasAhora = planning || daysAging !== null || Boolean(latestMoment) || Boolean(latestNote);
  const hasEvolucion = operations.length > 0 || standaloneMoments.length > 0 || Boolean(bottling) || Boolean(estimatedDays);
  const hasBarrica = Boolean(barrel);
  const hasDescubri = Boolean(originPlace) || varietyCards.length > 0 || wineLayers.length > 0 || Boolean(agingCard);

  // --- Evolution timeline: merge operations + standalone moments + bottling
  // (real or estimated) into one chronological log. ---
  const evolutionEntries: EvolutionEntry[] = [];
  for (const op of operations) {
    evolutionEntries.push({
      id: `op-${op.id}`,
      date: op.date,
      title: op.customerHeadline || op.operationType.name,
      note: op.customerNote || op.notes || null,
      completed: op.completed,
    });
  }
  // Every wine starts with the barrel being filled: show it on the aging start
  // date even when no customer-visible "Llenado" operation was logged.
  const isFilling = (name: string) => name.trim().toLowerCase() === "llenado";
  if (project.startDate && !operations.some((op) => isFilling(op.operationType.name))) {
    evolutionEntries.push({ id: "filling", date: project.startDate, title: "Llenado", note: null, completed: true });
  }
  for (const m of standaloneMoments) {
    evolutionEntries.push({ id: m.id, date: m.date, title: m.title, note: m.note ?? null, completed: true });
  }
  if (project.agingEndDate) {
    evolutionEntries.push({ id: "aging-end", date: project.agingEndDate, title: "Fin de crianza", note: null, completed: true });
  }
  if (bottling) {
    evolutionEntries.push({
      id: "bottling",
      date: bottling.bottlingDate,
      title: "Embotellado",
      completed: true,
      isBottling: true,
      bottleCount: bottling.bottleCount,
      bottleCountEstimated: bottling.bottleCountEstimated,
      litersObtained: bottling.litersObtained,
    });
  } else if (project.startDate && estimatedDays && !agingEnded) {
    // Estimated bottling only while the wine is still aging — once it left the barrel, no projection is shown.
    const estimated = new Date(project.startDate.getTime() + estimatedDays * 86_400_000);
    evolutionEntries.push({
      id: "bottling-estimate",
      date: estimated,
      title: "Embotellado",
      completed: false,
      isBottling: true,
      bottleCount: null,
      litersObtained: null,
    });
  }
  evolutionEntries.sort((a, b) => a.date.getTime() - b.date.getTime());
  const lastCompletedIndex = evolutionEntries.reduce(
    (acc, e, i) => (e.completed ? i : acc),
    -1
  );
  if (lastCompletedIndex >= 0) evolutionEntries[lastCompletedIndex].isNow = true;

  // "What's coming" on the Ahora panel — the earliest unfinished operation.
  const nextOp = operations.find((op) => !op.completed) ?? null;
  const now = new Date().getTime();

  // --- Barrel facts (tap-to-reveal), mapped from real data only. ---
  const facts: BarrelFact[] = barrel
    ? [
        { key: "type", label: "TIPO", value: barrel.type ?? "—", card: null },
        { key: "brand", label: "TONELERÍA", value: barrel.brand ?? barrelStory?.cooperageName ?? "—", card: barrelCard },
        { key: "alcohol", label: "ALCOHOL", value: project.alcohol ? `${String(project.alcohol).replace(".", ",")}%` : "—", card: null },
        { key: "volume", label: "VOLUMEN", value: barrel.volumeLiters ? `${barrel.volumeLiters} L` : "—", card: null },
        {
          key: "toast",
          label: "TUESTE",
          value: barrel.toastLevel ? TOAST_LEVEL_LABELS[barrel.toastLevel as ToastLevel] : "—",
          card: toastCard,
        },
      ]
    : [];

  const discoverCards = [...varietyCards, ...(agingCard ? [agingCard] : [])];

  const chapters: Chapter[] = [
    hasAhora && { id: "ahora", title: "Ahora", meta: daysAging !== null ? `${daysAging} días` : undefined },
    hasBarrica && { id: "barrica", title: "Su barrica", meta: barrel!.number },
    hasEvolucion && { id: "evolucion", title: "Evolución", meta: `${evolutionEntries.length} hitos` },
    hasDescubri && { id: "descubri", title: "Descubrí" },
    barrelStory && { id: "tu-barrica", title: "Conocé tu barrica", meta: barrelStory.modelName ?? barrelStory.cooperageName },
    hasStory && { id: "historia", title: "Su historia" },
    previousWines.length > 0 && { id: "vinos", title: "Mis vinos", meta: `${previousWines.length}` },
    { id: "regalo", title: "Regalar" },
].filter((c): c is Omit<Chapter, "num"> => Boolean(c)).map((c, i) => ({ ...c, num: String(i + 1).padStart(2, "0") }));

  return (
    <LightboxProvider>
      <IntroCurtain heroImage={coverImage} variety={project.variety} vintage={project.vintage} barrelNumber={barrel?.number ?? null} />
      <div style={{ background: "var(--cs-paper)" }}>
        {hasAhora && (
          <>
            <WineHero
              heroImage={coverImage}
              variety={project.variety}
              vintage={project.vintage}
              barrelNumber={barrel?.number ?? null}
              customerName={project.customer?.name ?? null}
              statusLabel={bottling ? "Embotellado" : agingEnded ? "Crianza finalizada" : planning ? "En definición" : "En crianza"}
            />
            {!planning && <NowPanel
              startDate={project.startDate}
              daysAging={daysAging ?? 0}
              progress={progress}
              estimatedMonths={project.estimatedAgingMonths ?? null}
              bottled={Boolean(bottling)}
              agingEnded={agingEnded}
              extra={barrel ? <BarrelTodayButton token={token} barrelNumber={barrel.number} wineName={project.name} /> : null}
              nextOperation={
                nextOp
                  ? {
                      date: nextOp.date,
                      title: nextOp.customerHeadline || nextOp.operationType.name,
                      daysAway: Math.max(0, Math.round((nextOp.date.getTime() - now) / 86_400_000)),
                    }
                  : null
              }
            />}
            {(() => {
              // "Lo último": whichever is newer — the latest task/moment (unchanged) or the winery's latest note.
              const latest = pickLatest(latestMoment, latestNote);
              return latest ? <LatestBand moment={latest} /> : null;
            })()}
          </>
        )}

        {hasBarrica && (
          <BarrelSection
            barrelNumber={barrel!.number}
            facts={facts}
            comparisonCard={comparisonCard}
          />
        )}

        {hasEvolucion && <EvolutionTimeline
            entries={evolutionEntries}
            startDate={project.startDate}
            daysAging={daysAging ?? 0}
            estimatedDays={estimatedDays}
            oakLabel={barrelCard?.title ?? null}
          />}

        {hasDescubri && (
          <DiscoverSection originPlace={originPlace} cards={discoverCards} />
        )}

        {wineLayers.length > 0 && (
          <ExplainedRings layers={wineLayers} agingPct={progress} />
        )}

        {barrelStory && <KnowYourBarrel story={barrelStory} barrelNumber={barrel.number} />}

        {hasStory && <StorySection text={project.story!.text} />}

        {previousWines.length > 0 && <PreviousWinesSection wines={previousWines.map(toPreviousWineView)} />}

        <OwnerArea
          token={token}
          wine={{
            name: project.name,
            vintage: `${project.variety}${project.vintage ? ` ${project.vintage}` : ""}`,
            origin: originPlace?.title ?? project.origin ?? "",
            barrel: barrel?.number ?? "",
            oak: barrelCard?.title ?? "",
          }}
          stateLabel={project.status === "planning" && !project.startDate ? "En definición" : "En crianza"}
        />

        {/* "Mi cuenta": a neutral entry point only — no financial data is rendered or sent with this page. */}
        <AccountSection token={token} demoScenarios={financeDemoScenarios()} />

        <WineFooter>
          <SessionGuard token={token} />
        </WineFooter>
      </div>

      {chapters.length > 0 && <ChapterMenu chapters={chapters} />}
    </LightboxProvider>
  );
}
