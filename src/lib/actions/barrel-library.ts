"use server";

import { guardForm, type FormState } from "@/lib/form-state";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdminSession } from "@/lib/auth-guard";
import { audit, type Actor } from "@/lib/owners/service";
import { identifyBarrel, reidentifyBarrels } from "@/lib/barrel-library/identify";
import { splitDesignation } from "@/lib/barrel-library/match";
import { isChapterKey, isIdentificationStatus, isLibraryStatus, SOURCE_KINDS } from "@/lib/barrel-library/status";
import { LIBRARY_PATH } from "@/lib/barrel-library/paths";

/**
 * Barrel library administration. Every write requires Dirección
 * (requireAdminSession); approvals and manual identifications are audit-logged.
 * The original inventory designation of a barrel is only ever set here, by
 * staff, and the matcher never rewrites it.
 */

async function actor(): Promise<Actor> {
  const s = await requireAdminSession();
  return { type: "staff", id: s.userId, name: s.name };
}

const COMBINING = /[̀-ͯ]/g;
function slugify(s: string) {
  return s.normalize("NFD").replace(COMBINING, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function text(fd: FormData, key: string, max = 6000): string | null {
  const v = fd.get(key);
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!t) return null;
  if (t.length > max) throw new Error(`El campo ${key} es demasiado largo.`);
  return t;
}

function int(fd: FormData, key: string, min: number, max: number): number | null {
  const t = text(fd, key, 10);
  if (t === null) return null;
  const n = Number(t);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`Valor inválido para ${key}.`);
  return n;
}

function httpsUrl(v: string | null): string | null {
  if (!v) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:") throw new Error();
    return u.toString();
  } catch {
    throw new Error("El enlace debe ser una dirección https:// válida.");
  }
}

function libraryStatus(fd: FormData): string {
  const s = text(fd, "status") ?? "draft";
  if (!isLibraryStatus(s)) throw new Error("Estado inválido.");
  return s;
}

async function uniqueSlug(base: string, exists: (slug: string) => Promise<boolean>) {
  const root = slugify(base) || "item";
  let slug = root;
  for (let i = 2; await exists(slug); i++) slug = `${root}-${i}`;
  return slug;
}

function refresh() {
  revalidatePath(LIBRARY_PATH, "layout");
}

// ---------------------------------------------------------------------------
// Cooperages
// ---------------------------------------------------------------------------

function cooperageFields(fd: FormData) {
  const name = text(fd, "name", 200);
  if (!name) throw new Error("La tonelería necesita un nombre.");
  return {
    name,
    legalName: text(fd, "legalName", 200),
    country: text(fd, "country", 120),
    location: text(fd, "location", 300),
    productionSites: text(fd, "productionSites", 1000),
    foundedYear: int(fd, "foundedYear", 1500, 2100),
    foundedNote: text(fd, "foundedNote", 1000),
    website: httpsUrl(text(fd, "website", 500)),
    matchTokens: text(fd, "matchTokens", 300),
    woodSourcing: text(fd, "woodSourcing"),
    seasoning: text(fd, "seasoning"),
    techniques: text(fd, "techniques"),
    innovations: text(fd, "innovations"),
    internalNotes: text(fd, "internalNotes"),
    status: libraryStatus(fd),
  };
}

export async function saveCooperage(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  return guardForm(async () => {
    const a = await actor();
    const data = cooperageFields(fd);
    const markVerified = fd.get("markVerified") === "on" ? { verifiedAt: new Date() } : {};
    let targetId = id;
    if (id) {
      await prisma.cooperage.update({ where: { id }, data: { ...data, ...markVerified } });
    } else {
      const slug = await uniqueSlug(data.name, async (s) => Boolean(await prisma.cooperage.findUnique({ where: { slug: s } })));
      targetId = (await prisma.cooperage.create({ data: { ...data, ...markVerified, slug } })).id;
    }
    await audit(a, "library.cooperage.save", { type: "cooperage", id: targetId! }, { status: data.status });
    refresh();
    redirect(`${LIBRARY_PATH}/tonelerias/${targetId}?guardado=1`);
  });
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

export async function saveModel(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  return guardForm(async () => {
    const a = await actor();
    const name = text(fd, "name", 200);
    const cooperageId = text(fd, "cooperageId", 64);
    if (!name || !cooperageId) throw new Error("El modelo necesita nombre y tonelería.");
    if (!(await prisma.cooperage.findUnique({ where: { id: cooperageId } }))) throw new Error("Tonelería inexistente.");
    const kind = text(fd, "kind") === "family" ? "family" : "model";
    const familyId = text(fd, "familyId", 64);
    if (familyId) {
      const fam = await prisma.barrelModel.findUnique({ where: { id: familyId } });
      if (!fam || fam.kind !== "family" || fam.cooperageId !== cooperageId || fam.id === id) throw new Error("La familia debe ser de la misma tonelería.");
    }
    const data = {
      name,
      cooperageId,
      kind,
      familyId: kind === "family" ? null : familyId,
      line: text(fd, "line", 300),
      oakSpecies: text(fd, "oakSpecies", 500),
      oakOrigin: text(fd, "oakOrigin", 500),
      grain: text(fd, "grain", 500),
      seasoning: text(fd, "seasoning", 500),
      toast: text(fd, "toast", 500),
      capacities: text(fd, "capacities", 300),
      agingGuidance: text(fd, "agingGuidance", 500),
      recommendedWines: text(fd, "recommendedWines", 1000),
      recommendedVarieties: text(fd, "recommendedVarieties", 500)?.toLowerCase() ?? null,
      sensoryGoals: text(fd, "sensoryGoals", 2000),
      period: text(fd, "period", 300),
      internalNotes: text(fd, "internalNotes"),
      status: libraryStatus(fd),
    };
    const markVerified = fd.get("markVerified") === "on" ? { verifiedAt: new Date() } : {};
    let targetId = id;
    if (id) {
      await prisma.barrelModel.update({ where: { id }, data: { ...data, ...markVerified } });
    } else {
      const slug = await uniqueSlug(name, async (s) => Boolean(await prisma.barrelModel.findUnique({ where: { slug: s } })));
      targetId = (await prisma.barrelModel.create({ data: { ...data, ...markVerified, slug } })).id;
    }
    await audit(a, "library.model.save", { type: "barrelModel", id: targetId! }, { status: data.status });
    refresh();
    redirect(`${LIBRARY_PATH}/modelos/${targetId}?guardado=1`);
  });
}

export async function saveVariant(modelId: string, id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  return guardForm(async () => {
    const a = await actor();
    const name = text(fd, "name", 200);
    if (!name) throw new Error("La variante necesita un nombre.");
    if (!(await prisma.barrelModel.findUnique({ where: { id: modelId } }))) throw new Error("Modelo inexistente.");
    const data = {
      name,
      toastCode: text(fd, "toastCode", 60),
      description: text(fd, "description", 2000),
      internalNotes: text(fd, "internalNotes"),
      status: libraryStatus(fd),
    };
    if (id) {
      const v = await prisma.barrelModelVariant.findUnique({ where: { id } });
      if (!v || v.modelId !== modelId) throw new Error("Variante inexistente.");
      await prisma.barrelModelVariant.update({ where: { id }, data });
    } else {
      const slug = await uniqueSlug(`${modelId}-${name}`, async (s) => Boolean(await prisma.barrelModelVariant.findUnique({ where: { slug: s } })));
      await prisma.barrelModelVariant.create({ data: { ...data, modelId, slug, verifiedAt: new Date() } });
    }
    await audit(a, "library.variant.save", { type: "barrelModel", id: modelId }, { variant: name, status: data.status });
    refresh();
    redirect(`${LIBRARY_PATH}/modelos/${modelId}?guardado=1`);
  });
}

// ---------------------------------------------------------------------------
// Sources and chapters (attached to a cooperage, a model or a variant)
// ---------------------------------------------------------------------------

type Target = { kind: "cooperage" | "model" | "variant"; id: string };

function targetData(t: Target) {
  return t.kind === "cooperage" ? { cooperageId: t.id } : t.kind === "model" ? { modelId: t.id } : { variantId: t.id };
}

async function backPath(t: Target) {
  if (t.kind === "cooperage") return `${LIBRARY_PATH}/tonelerias/${t.id}`;
  if (t.kind === "model") return `${LIBRARY_PATH}/modelos/${t.id}`;
  const v = await prisma.barrelModelVariant.findUniqueOrThrow({ where: { id: t.id }, select: { modelId: true } });
  return `${LIBRARY_PATH}/modelos/${v.modelId}`;
}

export async function addSource(target: Target, _prev: FormState, fd: FormData): Promise<FormState> {
  return guardForm(async () => {
    const a = await actor();
    const title = text(fd, "title", 300);
    const url = httpsUrl(text(fd, "url", 1000));
    if (!title || !url) throw new Error("La fuente necesita título y enlace.");
    const kind = text(fd, "kind") ?? "official";
    if (!(SOURCE_KINDS as readonly string[]).includes(kind)) throw new Error("Tipo de fuente inválido.");
    await prisma.knowledgeSource.create({
      data: {
        ...targetData(target),
        title,
        url,
        kind,
        publisher: text(fd, "publisher", 300),
        language: text(fd, "language", 10),
        supports: text(fd, "supports", 2000),
        accessedAt: new Date(),
      },
    });
    await audit(a, "library.source.add", { type: target.kind, id: target.id }, { url });
    refresh();
    redirect(`${await backPath(target)}?guardado=1`);
  });
}

export async function deleteSource(sourceId: string) {
  const a = await actor();
  const s = await prisma.knowledgeSource.findUniqueOrThrow({ where: { id: sourceId } });
  const target: Target = s.variantId ? { kind: "variant", id: s.variantId } : s.modelId ? { kind: "model", id: s.modelId } : { kind: "cooperage", id: s.cooperageId! };
  await prisma.knowledgeSource.delete({ where: { id: sourceId } });
  await audit(a, "library.source.delete", { type: target.kind, id: target.id }, { url: s.url });
  refresh();
  redirect(`${await backPath(target)}?guardado=1`);
}

export async function saveChapter(target: Target, chapter: string, _prev: FormState, fd: FormData): Promise<FormState> {
  return guardForm(async () => {
    const a = await actor();
    if (!isChapterKey(chapter)) throw new Error("Capítulo inválido.");
    const body = text(fd, "body", 8000);
    const status = libraryStatus(fd);
    const existing = await prisma.barrelKnowledgeChapter.findFirst({ where: { ...targetData(target), chapter } });
    if (!body) {
      if (existing) await prisma.barrelKnowledgeChapter.delete({ where: { id: existing.id } });
    } else if (existing) {
      await prisma.barrelKnowledgeChapter.update({ where: { id: existing.id }, data: { body, status } });
    } else {
      await prisma.barrelKnowledgeChapter.create({ data: { ...targetData(target), chapter, body, status } });
    }
    await audit(a, "library.chapter.save", { type: target.kind, id: target.id }, { chapter, status: body ? status : "deleted" });
    refresh();
    redirect(`${await backPath(target)}?guardado=1#cap-${chapter}`);
  });
}

// ---------------------------------------------------------------------------
// Aliases (inventory designation → cooperage / model / variant)
// ---------------------------------------------------------------------------

async function validLinks(cooperageId: string | null, modelId: string | null, variantId: string | null) {
  if (variantId && !modelId) throw new Error("Una variante requiere su modelo.");
  if (modelId && !cooperageId) throw new Error("Un modelo requiere su tonelería.");
  if (modelId) {
    const m = await prisma.barrelModel.findUnique({ where: { id: modelId } });
    if (!m || m.cooperageId !== cooperageId) throw new Error("El modelo no pertenece a esa tonelería.");
  }
  if (variantId) {
    const v = await prisma.barrelModelVariant.findUnique({ where: { id: variantId } });
    if (!v || v.modelId !== modelId) throw new Error("La variante no pertenece a ese modelo.");
  }
  if (cooperageId && !(await prisma.cooperage.findUnique({ where: { id: cooperageId } }))) throw new Error("Tonelería inexistente.");
}

export async function saveAlias(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  return guardForm(async () => {
    const a = await actor();
    const cooperageId = text(fd, "cooperageId", 64);
    const modelId = text(fd, "modelId", 64);
    const variantId = text(fd, "variantId", 64);
    const status = text(fd, "status") ?? "pending";
    if (!isIdentificationStatus(status)) throw new Error("Estado inválido.");
    if (status === "verified" && !modelId) throw new Error("«Verificado» requiere un modelo; si solo se conoce la tonelería, usá «Identificación parcial».");
    if (status === "partial" && !cooperageId) throw new Error("«Identificación parcial» requiere al menos la tonelería.");
    await validLinks(cooperageId, modelId, variantId);

    let labelKey: string;
    if (id) {
      labelKey = (await prisma.barrelAlias.findUniqueOrThrow({ where: { id } })).labelKey;
    } else {
      const raw = text(fd, "designation", 200);
      if (!raw) throw new Error("Escribí la denominación tal como figura en el inventario.");
      labelKey = splitDesignation(raw).labelKey;
      if (!labelKey) throw new Error("La denominación no es válida.");
    }
    const approved = status === "verified" || status === "partial";
    const data = {
      cooperageId,
      modelId,
      variantId,
      status,
      codesNote: text(fd, "codesNote", 2000),
      internalNotes: text(fd, "internalNotes", 2000),
      approvedById: approved ? a.id ?? null : null,
      approvedAt: approved ? new Date() : null,
    };
    const alias = id
      ? await prisma.barrelAlias.update({ where: { id }, data })
      : await prisma.barrelAlias.upsert({ where: { labelKey }, update: data, create: { ...data, labelKey, example: text(fd, "designation", 200) } });
    await audit(a, "library.alias.save", { type: "barrelAlias", id: alias.id }, { labelKey, status, modelId, variantId });
    // Approved equivalences apply at once to every automatically identified barrel with that designation.
    await reidentifyBarrels({ labelKey });
    refresh();
    redirect(`${LIBRARY_PATH}/equivalencias?guardado=1#alias-${alias.id}`);
  });
}

// ---------------------------------------------------------------------------
// Physical barrels
// ---------------------------------------------------------------------------

export async function saveBarrelInventory(barrelId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  return guardForm(async () => {
    const a = await actor();
    const inventoryName = text(fd, "inventoryName", 200);
    const year = int(fd, "manufactureYear", 1950, new Date().getFullYear() + 1);
    const confirmed = fd.get("manufactureYearConfirmed") === "on";
    // Confirming means staff checked the year (engraving, invoice): it then stays
    // fixed and the matcher stops proposing one. Unticked, the year is only a
    // candidate and is re-derived from the designation.
    await prisma.barrel.update({
      where: { id: barrelId },
      data: confirmed && year !== null
        ? { inventoryName, manufactureYear: year, manufactureYearConfirmed: true }
        : { inventoryName, manufactureYearConfirmed: false },
    });
    await identifyBarrel(barrelId);
    await audit(a, "library.barrel.inventory", { type: "barrel", id: barrelId }, { inventoryName, year, confirmed });
    refresh();
    redirect(`${LIBRARY_PATH}/barricas?guardado=1#barrica-${barrelId}`);
  });
}

export async function setBarrelIdentification(barrelId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  return guardForm(async () => {
    const a = await actor();
    if (fd.get("mode") === "auto") {
      await prisma.barrel.update({ where: { id: barrelId }, data: { identificationSource: "auto" } });
      await identifyBarrel(barrelId, { force: true });
      await audit(a, "library.barrel.auto", { type: "barrel", id: barrelId });
    } else {
      const cooperageId = text(fd, "cooperageId", 64);
      const modelId = text(fd, "modelId", 64);
      const variantId = text(fd, "variantId", 64);
      const status = text(fd, "status") ?? "pending";
      if (!isIdentificationStatus(status)) throw new Error("Estado inválido.");
      if (status === "verified" && !modelId) throw new Error("«Verificado» requiere un modelo.");
      if (status === "partial" && !cooperageId) throw new Error("«Identificación parcial» requiere al menos la tonelería.");
      await validLinks(cooperageId, modelId, variantId);
      await prisma.barrel.update({
        where: { id: barrelId },
        data: {
          cooperageId,
          barrelModelId: modelId,
          barrelVariantId: variantId,
          identificationStatus: status,
          identificationSource: "manual",
          identificationNote: text(fd, "note", 2000) ?? "Identificación manual.",
        },
      });
      await audit(a, "library.barrel.manual", { type: "barrel", id: barrelId }, { status, cooperageId, modelId, variantId });
    }
    refresh();
    redirect(`${LIBRARY_PATH}/barricas?guardado=1#barrica-${barrelId}`);
  });
}

export async function reidentifyAllBarrels() {
  const a = await actor();
  const n = await reidentifyBarrels();
  await audit(a, "library.barrel.reidentify_all", undefined, { count: n });
  refresh();
  redirect(`${LIBRARY_PATH}/barricas?reidentificadas=${n}`);
}
