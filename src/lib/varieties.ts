import { prisma } from "@/lib/prisma";

/**
 * A wine's variety is picked from the grape varieties saved in Conocimiento
 * (topic "variety"). Picking one sets both `varietyKnowledgeKey` (which drives
 * the variety card on the public page) and the plain `variety` text shown
 * around the admin, derived from the entry's title so the two never disagree.
 *
 * Drafts are selectable too: a variety just added in Conocimiento can be used
 * right away, and its card reaches the public page once it is published.
 * Archived entries are not offered (except the project's current one).
 */

export interface VarietyOption {
  key: string;
  title: string;
  status: string;
}

export async function listVarietyOptions(currentKey?: string | null): Promise<VarietyOption[]> {
  return prisma.knowledgeEntry.findMany({
    where: {
      topic: { key: "variety" },
      OR: [{ status: { in: ["published", "draft"] } }, ...(currentKey ? [{ key: currentKey }] : [])],
    },
    orderBy: [{ title: "asc" }],
    select: { key: true, title: true, status: true },
  });
}

/** Returns the variety for `key` if it is a selectable variety entry, else null. */
export async function findVariety(key: string, currentKey?: string | null): Promise<VarietyOption | null> {
  const entry = await prisma.knowledgeEntry.findUnique({
    where: { key },
    select: { key: true, title: true, status: true, topic: { select: { key: true } } },
  });
  if (!entry || entry.topic.key !== "variety") return null;
  if (entry.status === "archived" && entry.key !== currentKey) return null;
  return { key: entry.key, title: entry.title, status: entry.status };
}
