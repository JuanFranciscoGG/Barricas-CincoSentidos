import { prisma } from "@/lib/prisma";

/**
 * A project's region is always one of the places saved in Conocimiento
 * (topic "region") — never free text. Picking one sets both
 * `originKnowledgeKey` (which drives the origin map on the public page) and
 * the plain `origin` line shown around the admin, derived from the entry so
 * the two can never disagree.
 */

export interface RegionOption {
  key: string;
  title: string;
  locationLine: string | null;
}

export function regionLabel(r: { title: string; locationLine: string | null }) {
  return r.locationLine ? `${r.title}, ${r.locationLine}` : r.title;
}

/** Published regions, plus the project's current one even if it was unpublished since. */
export async function listRegionOptions(currentKey?: string | null): Promise<RegionOption[]> {
  return prisma.knowledgeEntry.findMany({
    where: { topic: { key: "region" }, OR: [{ status: "published" }, ...(currentKey ? [{ key: currentKey }] : [])] },
    orderBy: [{ title: "asc" }],
    select: { key: true, title: true, locationLine: true },
  });
}

/** Returns the region for `key` if it is a selectable region entry, else null. */
export async function findRegion(key: string, currentKey?: string | null): Promise<RegionOption | null> {
  const entry = await prisma.knowledgeEntry.findUnique({
    where: { key },
    select: { key: true, title: true, locationLine: true, status: true, topic: { select: { key: true } } },
  });
  if (!entry || entry.topic.key !== "region") return null;
  if (entry.status !== "published" && entry.key !== currentKey) return null;
  return { key: entry.key, title: entry.title, locationLine: entry.locationLine };
}
