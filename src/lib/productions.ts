import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { agingDays, agingMonths } from "@/lib/aging";
import { parseLocalDate, todayLocalMidnight } from "@/lib/dates";
import { findRegion, regionLabel } from "@/lib/regions";
import { findVariety } from "@/lib/varieties";

/**
 * Wine productions ("producciones").
 *
 * The BARREL is permanent: its number, physical characteristics, owners, PIN
 * and the public NFC/QR token (Barrel.publicToken) never change between wines.
 * Each WineProject is ONE wine produced in it, with its own data, aging dates,
 * operations, lab controls, photos and bottling. WineProject.barrelId links
 * every wine to its barrel forever; Barrel.projectId points at the barrel's
 * CURRENT wine — so there is exactly one current production per barrel by
 * construction, and every other wine linked to the barrel is a previous one.
 *
 * Nothing here ever deletes or rewrites a previous wine: starting a new
 * production only (1) records the current wine's aging end date when it was
 * still missing, (2) creates a new WineProject and (3) moves the barrel's
 * pointer — all in one transaction, guarded against concurrent starts.
 *
 * Framework-free (no next/* imports) so it can be tested directly.
 */

export class ProductionError extends Error {
  constructor(message: string, public fieldErrors: Record<string, string> = {}) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Pure helpers (aging math and customer-facing wording)
// ---------------------------------------------------------------------------

type AgingDates = { startDate: Date | null; agingEndDate: Date | null };

/**
 * Elapsed aging of a wine. While it is in the barrel the clock runs until
 * `now`; once staff record the aging end date it stops there for good, so a
 * finished or historical wine never keeps "aging" with the current date.
 */
export function productionAging(p: AgingDates, now: Date = new Date()) {
  const ended = Boolean(p.agingEndDate);
  const until = p.agingEndDate ?? now;
  return {
    ended,
    days: agingDays(p.startDate, until),
    months: agingMonths(p.startDate, until),
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Final aging length of a finished wine, from its real start and end dates
 * ("12 meses de crianza"). Null when either date is missing — never estimated.
 */
export function agingDurationLabel(p: AgingDates): string | null {
  const d = agingDuration(p);
  return d ? `${d} de crianza` : null;
}

/** "12 meses" (or "20 días" under a month) between the real start and end dates; null if either is missing. */
export function agingDuration(p: AgingDates): string | null {
  if (!p.startDate || !p.agingEndDate || p.agingEndDate < p.startDate) return null;
  const months = agingMonths(p.startDate, p.agingEndDate);
  if (months >= 1) return plural(months, "mes", "meses");
  return plural(agingDays(p.startDate, p.agingEndDate) ?? 0, "día", "días");
}

/** "Malbec 2025" — how a wine is named in the customer's collection. */
export function wineLabel(p: { variety: string; vintage: number | null }) {
  return p.vintage ? `${p.variety} ${p.vintage}` : p.variety;
}

const monthYear = (d: Date) => d.toLocaleDateString("es-AR", { month: "long", year: "numeric" });

/** The two short lines under each previous wine; only real data, empty parts are left out. */
export function previousWineSummary(p: AgingDates & { bottlingDate: Date | null; bottleCount: number | null; bottleCountEstimated?: boolean }) {
  const bottles = p.bottleCount ? `${plural(p.bottleCount, "botella", "botellas")}${p.bottleCountEstimated ? (p.bottleCount === 1 ? " estimada" : " estimadas") : ""}` : null;
  const parts = [agingDurationLabel(p), bottles].filter(Boolean);
  return {
    line: parts.length ? parts.join(" · ") : null,
    bottled: p.bottlingDate ? `Embotellado en ${monthYear(p.bottlingDate)}` : null,
  };
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

/**
 * Resolves a public NFC/QR token to its barrel and that barrel's CURRENT wine.
 * Tokens belong to barrels; a token that was issued per wine before
 * productions existed still resolves (through the wine's barrel), so no
 * printed card ever stops working.
 */
export async function resolveBarrelByToken(token: string) {
  if (typeof token !== "string" || token.length < 8 || token.length > 64) return null;
  const barrel = await prisma.barrel.findUnique({ where: { publicToken: token }, select: { id: true } });
  let barrelId = barrel?.id ?? null;
  if (!barrelId) {
    const legacy = await prisma.wineProject.findUnique({
      where: { publicToken: token },
      select: { barrelId: true, barrels: { orderBy: { createdAt: "asc" }, take: 1, select: { id: true } } },
    });
    barrelId = legacy?.barrelId ?? legacy?.barrels[0]?.id ?? null;
  }
  if (!barrelId) return null;
  return prisma.barrel.findUnique({ where: { id: barrelId }, include: { project: { include: { story: true, customer: true } } } });
}

/**
 * The public NFC/QR token under which a wine is reached: its barrel's token.
 * Used to revalidate the public page after staff edits a wine.
 */
export async function publicTokenForProject(projectId: string): Promise<string | null> {
  const p = await prisma.wineProject.findUnique({
    where: { id: projectId },
    select: { publicToken: true, barrel: { select: { publicToken: true } }, barrels: { orderBy: { createdAt: "asc" }, take: 1, select: { publicToken: true } } },
  });
  if (!p) return null;
  return p.barrel?.publicToken ?? p.barrels[0]?.publicToken ?? p.publicToken;
}

export interface PreviousWine {
  id: string;
  label: string;
  variety: string;
  vintage: number | null;
  vineyard: string | null;
  origin: string | null;
  alcohol: number | null;
  volumeLiters: number | null;
  startDate: Date | null;
  agingEndDate: Date | null;
  duration: string | null;
  bottlingDate: Date | null;
  bottleCount: number | null;
  bottleCountEstimated: boolean;
  closingNote: string | null;
  story: string | null;
  photos: { url: string; caption: string | null }[];
  summary: { line: string | null; bottled: string | null };
}

/**
 * The barrel's previous wines for the customer page, newest first. Scoped to
 * ONE barrel (the one the visitor unlocked) and excluding its current wine.
 * Only customer-safe fields are selected: internal notes, lab controls and
 * staff-only photos are never read here.
 */
export async function listPreviousProductions(barrelId: string, currentProjectId: string): Promise<PreviousWine[]> {
  const rows = await prisma.wineProject.findMany({
    where: { barrelId, id: { not: currentProjectId } },
    orderBy: [{ startDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    select: {
      id: true,
      variety: true,
      vintage: true,
      vineyard: true,
      origin: true,
      alcohol: true,
      volumeLiters: true,
      startDate: true,
      agingEndDate: true,
      closingNote: true,
      story: { select: { text: true, visible: true } },
      bottling: {
        orderBy: [{ bottlingDate: "desc" }, { createdAt: "desc" }],
        take: 1,
        select: { bottlingDate: true, bottleCount: true, bottleCountEstimated: true },
      },
      media: {
        where: { customerVisible: true, type: "photo" },
        orderBy: { capturedAt: "desc" },
        take: 6,
        select: { url: true, caption: true },
      },
    },
  });
  return rows.map((p) => {
    const b = p.bottling[0] ?? null;
    const bottlingDate = b?.bottlingDate ?? null;
    const bottleCount = b?.bottleCount ?? null;
    const bottleCountEstimated = b?.bottleCountEstimated ?? false;
    return {
      id: p.id,
      label: wineLabel(p),
      variety: p.variety,
      vintage: p.vintage,
      vineyard: p.vineyard,
      origin: p.origin,
      alcohol: p.alcohol,
      volumeLiters: p.volumeLiters,
      startDate: p.startDate,
      agingEndDate: p.agingEndDate,
      duration: agingDurationLabel(p),
      bottlingDate,
      bottleCount,
      bottleCountEstimated,
      closingNote: p.closingNote,
      story: p.story?.visible && p.story.text.trim() ? p.story.text : null,
      photos: p.media,
      summary: previousWineSummary({ ...p, bottlingDate, bottleCount, bottleCountEstimated }),
    };
  });
}

/** Every wine of a barrel for the admin panel (current one included), newest first. */
export async function listBarrelProductions(barrelId: string) {
  const barrel = await prisma.barrel.findUnique({ where: { id: barrelId }, select: { projectId: true } });
  if (!barrel) return [];
  const rows = await prisma.wineProject.findMany({
    where: { OR: [{ barrelId }, { id: barrel.projectId }] },
    orderBy: [{ startDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    include: { bottling: { orderBy: [{ bottlingDate: "desc" }, { createdAt: "desc" }], take: 1 } },
  });
  return rows.map((p) => ({ ...p, isCurrent: p.id === barrel.projectId }));
}

/**
 * The wine an admin page works on: the barrel's current wine, or — with
 * `productionId` — one of its previous wines. An id that is not a wine of
 * THIS barrel resolves to null (the page then 404s), so a production id from
 * another barrel can never be edited through this barrel's URLs.
 */
export async function resolveAdminProduction(barrelId: string, productionId?: string | null) {
  const barrel = await prisma.barrel.findUnique({ where: { id: barrelId }, select: { id: true, projectId: true } });
  if (!barrel) return null;
  if (!productionId || productionId === barrel.projectId) return { barrelId, projectId: barrel.projectId, isCurrent: true };
  const p = await prisma.wineProject.findFirst({ where: { id: productionId, barrelId }, select: { id: true } });
  return p ? { barrelId, projectId: p.id, isCurrent: false } : null;
}

// ---------------------------------------------------------------------------
// Starting a new production
// ---------------------------------------------------------------------------

const blank = (v: unknown) => (typeof v === "string" ? v.trim() : v);
const optionalText = (max: number, label: string) =>
  z.preprocess(blank, z.string().max(max, `${label}: máximo ${max} caracteres.`).optional()).transform((v) => (v ? v : null));
const optionalNumber = (label: string, min: number, max: number, integer = false) =>
  z
    .preprocess((v) => {
      const s = typeof v === "string" ? v.trim().replace(",", ".") : v;
      return s === "" || s === undefined || s === null ? undefined : Number(s);
    }, z.number({ error: `${label}: ingresá un número válido.` }).min(min, `${label}: mínimo ${min}.`).max(max, `${label}: máximo ${max}.`).optional())
    .refine((n) => n === undefined || !integer || Number.isInteger(n), { message: `${label}: tiene que ser un número entero.` })
    .transform((n) => (n === undefined ? null : n));
const optionalDate = (label: string) =>
  z
    .preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : blank(v)), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${label}: fecha inválida.`).optional())
    .refine((s) => !s || !Number.isNaN(parseLocalDate(s).getTime()), { message: `${label}: fecha inválida.` })
    .transform((s) => (s ? parseLocalDate(s) : null));

const newProductionSchema = z.object({
  expectedCurrentId: z.preprocess(blank, z.string().min(1, "Recargá la página e intentá de nuevo.")),
  confirm: z.literal("on", { error: "Confirmá que querés iniciar una nueva producción." }),
  previousAgingEndDate: optionalDate("Fin de crianza del vino actual"),
  name: z.preprocess(blank, z.string().min(1, "El nombre es obligatorio.").max(120, "Nombre: máximo 120 caracteres.")),
  // Normally empty: the variety comes from varietyKnowledgeKey (see startNewProduction).
  variety: optionalText(80, "Variedad"),
  vintage: optionalNumber("Añada", 1900, 2100, true),
  vineyard: optionalText(120, "Viñedo"),
  volumeLiters: optionalNumber("Volumen", 0, 1_000_000),
  alcohol: optionalNumber("Alcohol", 0, 25),
  startDate: optionalDate("Inicio de crianza"),
  estimatedAgingMonths: optionalNumber("Crianza estimada", 1, 120, true),
  originKnowledgeKey: optionalText(120, "Región"),
  varietyKnowledgeKey: optionalText(120, "Variedad (conocimiento)"),
});

export type RawForm = Record<string, FormDataEntryValue | boolean | null | undefined>;

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  throw new ProductionError(Object.values(fieldErrors)[0] ?? "Revisá los datos.", fieldErrors);
}

/**
 * Starts a new wine in an existing barrel. The barrel, its customer, owners,
 * PIN and public NFC/QR link are reused untouched; the current wine becomes a
 * previous one with all its data intact.
 *
 * `expectedCurrentId` is the wine the admin saw as current when opening the
 * form. The barrel row is locked and its pointer is only moved if it still
 * points there, so two simultaneous requests can never both succeed (the
 * second fails and its whole transaction is rolled back).
 */
export async function startNewProduction(barrelId: string, raw: RawForm, actor: { userId: string; name?: string | null }) {
  const d = parse(newProductionSchema, raw);
  const startDate = d.startDate ?? todayLocalMidnight();

  const region = d.originKnowledgeKey ? await findRegion(d.originKnowledgeKey) : null;
  if (d.originKnowledgeKey && !region) throw new ProductionError("Elegí una región guardada en Conocimiento.", { originKnowledgeKey: "Región inválida." });
  const varietyEntry = d.varietyKnowledgeKey ? await findVariety(d.varietyKnowledgeKey) : null;
  if (d.varietyKnowledgeKey && !varietyEntry) throw new ProductionError("Elegí una variedad guardada en Conocimiento.", { varietyKnowledgeKey: "Variedad inválida." });
  const variety = varietyEntry?.title ?? d.variety;
  if (!variety) throw new ProductionError("La variedad es obligatoria.", { varietyKnowledgeKey: "Elegí una variedad de Conocimiento." });

  return prisma.$transaction(async (tx) => {
    // Serialize every production change on this barrel.
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Barrel" WHERE "id" = ${barrelId} FOR UPDATE`;
    if (locked.length === 0) throw new ProductionError("Barrica no encontrada.");
    const barrel = await tx.barrel.findUniqueOrThrow({ where: { id: barrelId }, include: { project: true } });
    if (barrel.projectId !== d.expectedCurrentId) {
      throw new ProductionError("El vino actual de esta barrica cambió mientras completabas el formulario. Recargá la página y revisá antes de continuar.");
    }
    const current = barrel.project;

    // The current wine must have left the barrel before a new one enters.
    let currentEnd = current.agingEndDate;
    if (!currentEnd) {
      if (!d.previousAgingEndDate) {
        throw new ProductionError("Indicá cuándo terminó la crianza del vino actual.", { previousAgingEndDate: "Falta la fecha de fin de crianza." });
      }
      currentEnd = d.previousAgingEndDate;
    }
    if (current.startDate && currentEnd < current.startDate) {
      throw new ProductionError("El fin de crianza no puede ser anterior a su inicio.", { previousAgingEndDate: "Anterior al inicio de la crianza." });
    }
    if (startDate < currentEnd) {
      throw new ProductionError("El nuevo vino no puede empezar su crianza antes de que el anterior deje la barrica.", { startDate: "Anterior al fin de crianza del vino actual." });
    }

    // Only fills in what was missing on the previous wine — nothing else of it changes.
    if (!current.agingEndDate || !current.barrelId) {
      await tx.wineProject.update({
        where: { id: current.id },
        data: { agingEndDate: currentEnd, barrelId: current.barrelId ?? barrel.id },
      });
    }

    const created = await tx.wineProject.create({
      data: {
        customerId: current.customerId,
        barrelId: barrel.id,
        name: d.name,
        variety,
        vintage: d.vintage,
        vineyard: d.vineyard,
        origin: region ? regionLabel(region) : null,
        originKnowledgeKey: region?.key ?? null,
        varietyKnowledgeKey: varietyEntry?.key ?? null,
        volumeLiters: d.volumeLiters,
        alcohol: d.alcohol,
        startDate,
        estimatedAgingMonths: d.estimatedAgingMonths,
        status: "aging",
        createdById: actor.userId,
        stages: {
          create: [
            // Same default stages as a project created from scratch (src/lib/actions/projects.ts).
            { name: "Llenado", sortOrder: 0, startedAt: startDate },
            { name: "Crianza", sortOrder: 1 },
            { name: "Embotellado", sortOrder: 2 },
          ],
        },
      },
    });

    const moved = await tx.barrel.updateMany({ where: { id: barrel.id, projectId: current.id }, data: { projectId: created.id } });
    if (moved.count !== 1) throw new ProductionError("No se pudo iniciar la producción. Recargá la página e intentá de nuevo.");

    await tx.auditLog.create({
      data: {
        actorType: "staff",
        actorId: actor.userId,
        actorName: actor.name ?? null,
        action: "production.started",
        targetType: "Barrel",
        targetId: barrel.id,
        details: JSON.stringify({ previousProjectId: current.id, newProjectId: created.id }),
      },
    });

    return { barrelId: barrel.id, publicToken: barrel.publicToken, previousProjectId: current.id, projectId: created.id };
  });
}
