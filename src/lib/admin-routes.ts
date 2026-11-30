import { prisma } from "@/lib/prisma";

/**
 * Admin URLs are keyed by BARREL id: the unified "Barricas" section replaced the
 * old Proyectos section. The WineProject row is unchanged and still holds the
 * wine data; each admin page resolves it from the barrel.
 */
export const barrelPath = (barrelId: string, sub = "") => `/dashboard/barrels/${barrelId}${sub}`;

/**
 * The barrel an admin lands on for a project: the barrel the wine was produced
 * in (also for a previous wine), else its first barrel, or null without barrels.
 */
export async function primaryBarrelId(projectId: string): Promise<string | null> {
  const p = await prisma.wineProject.findUnique({ where: { id: projectId }, select: { barrelId: true } });
  if (p?.barrelId) return p.barrelId;
  const b = await prisma.barrel.findFirst({ where: { projectId }, orderBy: { createdAt: "asc" }, select: { id: true } });
  return b?.id ?? null;
}

/** Admin URL of one wine of a barrel: the plain barrel URL for its current wine, `?produccion=` for a previous one. */
export const productionPath = (barrelId: string, sub: string, productionId: string | null | undefined) =>
  productionId ? `${barrelPath(barrelId, sub)}?produccion=${encodeURIComponent(productionId)}` : barrelPath(barrelId, sub);
