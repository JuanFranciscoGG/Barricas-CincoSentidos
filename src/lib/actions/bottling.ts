"use server";

import { guardForm, type FormState } from "@/lib/form-state";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { barrelPath, primaryBarrelId } from "@/lib/admin-routes";
import { requireStaffSession } from "@/lib/auth-guard";
import { parseLocalDate } from "@/lib/dates";
import { saveUploadedFile } from "@/lib/upload";
import { publicTokenForProject } from "@/lib/productions";

export async function createBottlingRecord(_prev: FormState, formData: FormData): Promise<FormState> {
  return guardForm(async () => {
    await requireStaffSession();

    const projectId = String(formData.get("projectId"));
    const bottlingDateStr = String(formData.get("bottlingDate") || "");
    const litersObtained = Number(formData.get("litersObtained") || "") || null;
    const bottleCount = Number(formData.get("bottleCount") || "") || null;
    const bottleFormat = String(formData.get("bottleFormat") || "750ml").trim() || "750ml";
    const labelStatus = String(formData.get("labelStatus") || "undecided");
    const notes = String(formData.get("notes") || "").trim() || null;
    const bottleCountEstimated = formData.get("bottleCountEstimated") === "on";

    if (!projectId || !bottlingDateStr) {
      throw new Error("Faltan datos para registrar el embotellado.");
    }

    let photoUrl: string | null = null;
    const photo = formData.get("photo");
    if (photo instanceof File && photo.size > 0) {
      photoUrl = await saveUploadedFile(photo);
    }

    await prisma.bottlingRecord.create({
      data: {
        projectId,
        bottlingDate: parseLocalDate(bottlingDateStr),
        litersObtained,
        bottleCount,
        bottleCountEstimated,
        bottleFormat,
        labelStatus,
        photoUrl,
        notes,
      },
    });

    await prisma.wineProject.update({
      where: { id: projectId },
      data: { status: "bottled" },
    });

    revalidatePath("/dashboard/barrels", "layout");
    const token = await publicTokenForProject(projectId);
    if (token) revalidatePath(`/wine/${token}`);
    const barrelId = await primaryBarrelId(projectId);
    // Bottling a previous wine (recorded after a new one started) returns to that wine's view.
    const isCurrent = barrelId ? (await prisma.barrel.count({ where: { id: barrelId, projectId } })) > 0 : true;
    redirect(barrelId ? `${barrelPath(barrelId)}?${isCurrent ? "" : `produccion=${encodeURIComponent(projectId)}&`}logged=1` : "/dashboard/barrels");
  });
}

export interface BottlingEditState {
  ok?: boolean;
  error?: string;
  notice?: string;
}

/**
 * Correct an existing bottling record (date, bottles, liters, "estimated").
 * The bottle count can never go below the bottles already dedicated plus those
 * reserved for owners with a limit, so gifts never exceed the stock.
 */
export async function updateBottlingRecordAction(recordId: string, _prev: BottlingEditState, formData: FormData): Promise<BottlingEditState> {
  await requireStaffSession();
  const record = await prisma.bottlingRecord.findUnique({ where: { id: recordId } });
  if (!record) return { error: "Embotellado no encontrado." };

  const dateStr = String(formData.get("bottlingDate") || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return { error: "Fecha de embotellado inválida." };
  const countRaw = String(formData.get("bottleCount") || "").trim();
  const bottleCount = countRaw === "" ? null : Number(countRaw);
  if (bottleCount !== null && (!Number.isInteger(bottleCount) || bottleCount < 0 || bottleCount > 100000)) return { error: "Botellas: ingresá un número entero." };
  const litersRaw = String(formData.get("litersObtained") || "").trim().replace(",", ".");
  const litersObtained = litersRaw === "" ? null : Number(litersRaw);
  if (litersObtained !== null && (!Number.isFinite(litersObtained) || litersObtained < 0)) return { error: "Litros: ingresá un número válido." };

  // Only the latest bottling of the wine counts as its stock.
  const latest = await prisma.bottlingRecord.findFirst({ where: { projectId: record.projectId }, orderBy: [{ bottlingDate: "desc" }, { createdAt: "desc" }] });
  if (latest?.id === record.id) {
    const [gifted, reserved] = await Promise.all([
      prisma.gift.count({ where: { projectId: record.projectId, status: "completed" } }),
      prisma.barrelOwnership.findMany({ where: { endedAt: null, allocation: { gt: 0 }, barrel: { projectId: record.projectId } }, include: { gifts: { where: { status: "completed" }, select: { id: true } } } }),
    ]);
    const minimum = gifted + reserved.reduce((n, a) => n + Math.max(0, a.allocation - a.gifts.length), 0);
    if ((bottleCount ?? 0) < minimum) return { error: `No puede ser menos de ${minimum}: ya hay botellas dedicadas o reservadas para clientes con límite.` };
  }

  await prisma.bottlingRecord.update({
    where: { id: recordId },
    data: { bottlingDate: parseLocalDate(dateStr), bottleCount, litersObtained, bottleCountEstimated: formData.get("bottleCountEstimated") === "on" },
  });
  revalidatePath("/dashboard/barrels", "layout");
  const token = await publicTokenForProject(record.projectId);
  if (token) revalidatePath(`/wine/${token}`);
  return { ok: true, notice: "Embotellado actualizado." };
}
