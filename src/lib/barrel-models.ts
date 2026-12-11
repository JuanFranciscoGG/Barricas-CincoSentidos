import "server-only";
import { prisma } from "@/lib/prisma";

export interface BarrelModelOption {
  id: string;
  name: string;
  cooperage: string;
  draft: boolean;
}

/** Library models staff can pick when creating a barrel (not hidden), grouped by cooperage. */
export async function listBarrelModelOptions(): Promise<BarrelModelOption[]> {
  const rows = await prisma.barrelModel.findMany({
    where: { status: { not: "hidden" }, kind: "model" },
    select: { id: true, name: true, status: true, cooperage: { select: { name: true } } },
    orderBy: [{ cooperage: { name: "asc" } }, { name: "asc" }],
  });
  return rows.map((m) => ({ id: m.id, name: m.name, cooperage: m.cooperage.name, draft: m.status === "draft" }));
}

export async function findBarrelModel(id: string) {
  return prisma.barrelModel.findFirst({ where: { id, status: { not: "hidden" }, kind: "model" }, select: { id: true, name: true, cooperageId: true } });
}
