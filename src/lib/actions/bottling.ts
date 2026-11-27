"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { barrelPath, primaryBarrelId } from "@/lib/admin-routes";
import { requireStaffSession } from "@/lib/auth-guard";
import { parseLocalDate } from "@/lib/dates";
import { saveUploadedFile } from "@/lib/upload";
import { publicTokenForProject } from "@/lib/productions";

export async function createBottlingRecord(formData: FormData) {
  await requireStaffSession();

  const projectId = String(formData.get("projectId"));
  const bottlingDateStr = String(formData.get("bottlingDate") || "");
  const litersObtained = Number(formData.get("litersObtained") || "") || null;
  const bottleCount = Number(formData.get("bottleCount") || "") || null;
  const bottleFormat = String(formData.get("bottleFormat") || "750ml").trim() || "750ml";
  const labelStatus = String(formData.get("labelStatus") || "undecided");
  const notes = String(formData.get("notes") || "").trim() || null;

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
}
