"use server";

import { guardForm, type FormState } from "@/lib/form-state";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { barrelPath, primaryBarrelId } from "@/lib/admin-routes";
import { requireStaffSession } from "@/lib/auth-guard";
import { parseLocalDate, todayLocalMidnight } from "@/lib/dates";
import { saveUploadedFile } from "@/lib/upload";
import { isOperationCategory } from "@/lib/operation-catalog";

function numOrNull(v: FormDataEntryValue | null): number | null {
  if (!v) return null;
  const s = String(v).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export async function logOperation(_prev: FormState, formData: FormData): Promise<FormState> {
  return guardForm(async () => {
    const session = await requireStaffSession();

    const projectId = String(formData.get("projectId"));
    const barrelId = String(formData.get("barrelId") || "") || null;
    const stageId = String(formData.get("stageId") || "") || null;
    const operationTypeId = String(formData.get("operationTypeId"));
    const dateStr = String(formData.get("date"));
    const notes = String(formData.get("notes") || "") || null;
    const featured = formData.get("featured") === "on";
    const customerVisible = featured || formData.get("customerVisible") === "on";
    const customerHeadline = String(formData.get("customerHeadline") || "").trim() || null;
    const customerNote = String(formData.get("customerNote") || "").trim() || null;
    const wantsAnother = formData.get("redirectMode") === "again";

    if (!projectId || !operationTypeId || !dateStr) {
      throw new Error("Faltan datos para registrar la operación.");
    }

    const operationType = await prisma.operationType.findUnique({ where: { id: operationTypeId } });
    if (!operationType || !operationType.active) throw new Error("Tipo de operación inválido.");
    // An operation must stay with its own wine: the barrel has to be that wine's barrel
    // (its current barrel, or the barrel a previous wine was produced in).
    if (barrelId) {
      const ok = await prisma.barrel.count({ where: { id: barrelId, OR: [{ projectId }, { productions: { some: { id: projectId } } }] } });
      if (!ok) throw new Error("La barrica no corresponde a este vino.");
    }

    const date = parseLocalDate(dateStr);
    const completed = date <= todayLocalMidnight();

    const operation = await prisma.operation.create({
      data: {
        projectId,
        barrelId,
        stageId,
        operationTypeId,
        date,
        notes,
        completed,
        customerVisible,
        featured,
        customerHeadline,
        customerNote,
        createdById: session.userId,
      },
    });

    // «Llenado» on a wine still being defined: the aging starts on that date.
    if (operationType.name.trim().toLowerCase() === "llenado" && completed) {
      await startAgingOnFilling(projectId, barrelId, date);
    }

    // Lab fields — only ever shown in the UI for lab-analysis operations, but
    // harmless to persist whenever the form actually carried them.
    const brix = numOrNull(formData.get("brix"));
    const ph = numOrNull(formData.get("ph"));
    const totalSo2 = numOrNull(formData.get("totalSo2"));
    const volatileAcid = numOrNull(formData.get("volatileAcid"));
    const sensoryNotes = String(formData.get("sensoryNotes") || "").trim() || null;
    if (brix !== null || ph !== null || totalSo2 !== null || volatileAcid !== null || sensoryNotes) {
      await prisma.labControl.create({
        data: { operationId: operation.id, brix, ph, totalSo2, volatileAcid, sensoryNotes },
      });
    }

    // Optional quick photo capture — one input, no separate upload screen.
    const photo = formData.get("photo");
    if (photo instanceof File && photo.size > 0) {
      const url = await saveUploadedFile(photo);
      await prisma.mediaItem.create({
        data: {
          projectId,
          operationId: operation.id,
          url,
          type: "photo",
          caption: customerNote,
          customerVisible,
          capturedAt: date,
          uploadedById: session.userId,
        },
      });
    }

    revalidatePath("/dashboard/barrels", "layout");
    revalidatePath("/dashboard");
    const landing = barrelId ?? (await primaryBarrelId(projectId));
    if (!landing) redirect("/dashboard/barrels");
    // Logged on a previous wine of the barrel: stay on that wine (?produccion=).
    const isCurrent = (await prisma.barrel.count({ where: { id: landing, projectId } })) > 0;
    const q = (extra: string) => `?${isCurrent ? "" : `produccion=${encodeURIComponent(projectId)}&`}${extra}`.replace(/[?&]$/, "");

    // Bottling is a milestone, not just another log line — send staff straight
    // into the quick bottling-record form instead of the generic project page.
    if (operationType.systemKey === "bottling") {
      redirect(`${barrelPath(landing, "/bottling/new")}${q("")}`);
    }
    if (wantsAnother) {
      redirect(`${barrelPath(landing, "/log")}${q("saved=1")}`);
    }
    redirect(`${barrelPath(landing)}${q("logged=1")}`);
  });
}

function parseTypeFields(formData: FormData) {
  const name = String(formData.get("name") || "").trim();
  if (!name) throw new Error("El tipo de operación necesita un nombre.");
  const category = String(formData.get("category") || "recurring");
  return {
    name,
    description: String(formData.get("description") || "").trim() || null,
    category: isOperationCategory(category) ? category : "recurring",
    defaultCustomerVisible: formData.get("defaultCustomerVisible") === "on",
    color: String(formData.get("color") || "") || null,
  };
}

async function assertNameFree(name: string, exceptId?: string) {
  const clash = await prisma.operationType.findUnique({ where: { name } });
  if (clash && clash.id !== exceptId) {
    throw new Error(`Ya existe un tipo llamado "${name}"${clash.active ? "" : " (archivado)"}.`);
  }
}

export async function createOperationType(_prev: FormState, formData: FormData): Promise<FormState> {
  return guardForm(async () => {
    await requireStaffSession();
    const data = parseTypeFields(formData);
    await assertNameFree(data.name);
    const last = await prisma.operationType.aggregate({ _max: { sortOrder: true } });
    await prisma.operationType.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? -1) + 1 } });
    revalidateCatalog();
    return { notice: "Tipo de operación creado." };
  });
}

export async function updateOperationType(_prev: FormState, formData: FormData): Promise<FormState> {
  return guardForm(async () => {
    await requireStaffSession();
    const id = String(formData.get("id"));
    const data = parseTypeFields(formData);
    await assertNameFree(data.name, id);
    await prisma.operationType.update({ where: { id }, data });
    revalidateCatalog();
    return { notice: "Cambios guardados." };
  });
}

// Swap with the neighbor and renumber, so order stays dense and stable even if
// sortOrder values were duplicated (e.g. rows created before the catalog).
export async function moveOperationType(formData: FormData) {
  await requireStaffSession();
  const id = String(formData.get("id"));
  const dir = formData.get("dir") === "up" ? -1 : 1;
  const all = await prisma.operationType.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const i = all.findIndex((t) => t.id === id);
  const j = i + dir;
  if (i === -1 || j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  await prisma.$transaction(
    all.map((t, idx) => prisma.operationType.update({ where: { id: t.id }, data: { sortOrder: idx } })),
  );
  revalidateCatalog();
}

export async function setOperationTypeActive(formData: FormData) {
  await requireStaffSession();
  const id = String(formData.get("id"));
  await prisma.operationType.update({ where: { id }, data: { active: formData.get("active") === "true" } });
  revalidateCatalog();
}

// Hard delete only when nothing references the type; otherwise history would
// lose its label, so the type is archived instead.
export async function deleteOperationType(formData: FormData) {
  await requireStaffSession();
  const id = String(formData.get("id"));
  const used = await prisma.operation.count({ where: { operationTypeId: id } });
  if (used > 0) {
    await prisma.operationType.update({ where: { id }, data: { active: false } });
  } else {
    await prisma.operationType.delete({ where: { id } });
  }
  revalidateCatalog();
}

function revalidateCatalog() {
  revalidatePath("/dashboard/operation-types");
  revalidatePath("/dashboard/barrels", "layout");
}

export async function createStage(_prev: FormState, formData: FormData): Promise<FormState> {
  return guardForm(async () => {
    await requireStaffSession();
    const projectId = String(formData.get("projectId"));
    const name = String(formData.get("name") || "").trim();
    if (!projectId || !name) throw new Error("La etapa necesita un nombre.");

    const count = await prisma.projectStage.count({ where: { projectId } });
    await prisma.projectStage.create({
      data: { projectId, name, sortOrder: count, startedAt: new Date() },
    });
    revalidatePath("/dashboard/barrels", "layout");
    return { notice: "Etapa agregada." };
  });
}

/**
 * A barrel is created "En definición" (bought, not filled). Logging its «Llenado» sets the wine's
 * start date, moves it to "En crianza", fills the barrel and completes the Llenado stage / starts
 * Crianza. Only fills in what is missing: a wine already aging keeps its own dates.
 */
async function startAgingOnFilling(projectId: string, barrelId: string | null, date: Date) {
  const project = await prisma.wineProject.findUnique({ where: { id: projectId }, select: { status: true, startDate: true } });
  if (!project || project.status !== "planning") return;
  await prisma.$transaction(async (tx) => {
    await tx.wineProject.update({ where: { id: projectId }, data: { status: "aging", startDate: project.startDate ?? date } });
    if (barrelId) await tx.barrel.updateMany({ where: { id: barrelId, status: "empty" }, data: { status: "filled" } });
    const stages = await tx.projectStage.findMany({ where: { projectId }, select: { id: true, name: true, startedAt: true, completedAt: true } });
    const byName = (n: string) => stages.find((s) => s.name.trim().toLowerCase() === n);
    const filling = byName("llenado");
    if (filling) await tx.projectStage.update({ where: { id: filling.id }, data: { startedAt: filling.startedAt ?? date, completedAt: filling.completedAt ?? date } });
    const aging = byName("crianza");
    if (aging && !aging.startedAt) await tx.projectStage.update({ where: { id: aging.id }, data: { startedAt: date } });
  });
}
