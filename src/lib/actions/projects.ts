"use server";

import { guardForm, type FormState } from "@/lib/form-state";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { findRegion, regionLabel } from "@/lib/regions";
import { findBarrelModel } from "@/lib/barrel-models";
import { findVariety } from "@/lib/varieties";
import { barrelPath, primaryBarrelId } from "@/lib/admin-routes";
import { requireStaffSession } from "@/lib/auth-guard";
import { assignOwner, createOwner, type Actor } from "@/lib/owners/service";
import { can } from "@/lib/finance/permissions";
import { applyAutoChargesSafely, autoChargesQuery } from "@/lib/finance/auto-charges";

// Sentinels of the client selects (src/components/project/CustomerOwnerFields.tsx).
const OWNER_FROM_CUSTOMER = "__customer__";
const NEW_CLIENT = "__new__";

/**
 * The internal customer record behind a client (Owner): every wine project still
 * hangs from a Customer. Matched by email; a client without email gets a stable
 * placeholder address so the same record is reused for all of their barrels.
 */
async function customerForClient(owner: { id: string; name: string; email: string | null; phone: string | null }, staffId: string) {
  const email = owner.email?.trim().toLowerCase() || `cliente-${owner.id}@sin-email.invalid`;
  const existing = await prisma.customer.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
  if (existing) return existing.id;
  return (await prisma.customer.create({ data: { name: owner.name, email, phone: owner.phone, createdById: staffId }, select: { id: true } })).id;
}

export async function createProject(_prev: FormState, formData: FormData): Promise<FormState> {
  return guardForm(async () => {
    const session = await requireStaffSession();

    let customerId = String(formData.get("customerId") || "");
    const name = String(formData.get("name") || "").trim();
    const varietyKey = String(formData.get("varietyKnowledgeKey") || "").trim();
    const vintageRaw = String(formData.get("vintage") || "");
    const regionKey = String(formData.get("originKnowledgeKey") || "").trim();
    const barrelNumber = String(formData.get("barrelNumber") || "").trim();
    const modelId = String(formData.get("barrelModelId") || "").trim();
    // Only Dirección manages owners (as everywhere else); other roles create the barrel without one.
    const isAdmin = session.role === "owner_admin";
    // Dirección's form: a single «Cliente» (an existing one, or NEW_CLIENT with its details).
    const clientChoice = isAdmin ? String(formData.get("clientChoice") || "").trim() : "";
    const ownerChoice = isAdmin ? String(formData.get("ownerChoice") || "").trim() : "";
    const newClient = {
      name: String(formData.get("clientName") || "").trim(),
      phone: String(formData.get("clientPhone") || "").trim() || null,
      email: String(formData.get("clientEmail") || "").trim() || null,
    };

    if ((!customerId && !clientChoice) || !name || !varietyKey || !barrelNumber) {
      throw new Error("Cliente, nombre, variedad y número de barrica son obligatorios.");
    }
    if (isAdmin && !ownerChoice && !clientChoice) throw new Error("Elegí el cliente de la barrica.");
    if (clientChoice === NEW_CLIENT && newClient.name.length < 2) throw new Error("Escribí el nombre del cliente nuevo.");
    if (clientChoice && clientChoice !== NEW_CLIENT) {
      const owner = await prisma.owner.findUnique({ where: { id: clientChoice }, select: { status: true } });
      if (!owner || owner.status !== "active") throw new Error("Elegí un cliente activo.");
    }
    if (await prisma.barrel.findUnique({ where: { number: barrelNumber }, select: { id: true } })) {
      throw new Error(`Ya existe una barrica con el número ${barrelNumber}.`);
    }
    const customer = customerId
      ? await prisma.customer.findUnique({ where: { id: customerId }, select: { name: true, email: true, phone: true } })
      : null;
    if (customerId && !customer) throw new Error("Cliente inexistente.");
    if (ownerChoice && ownerChoice !== OWNER_FROM_CUSTOMER) {
      const owner = await prisma.owner.findUnique({ where: { id: ownerChoice }, select: { status: true } });
      if (!owner || owner.status !== "active") throw new Error("Elegí un cliente activo.");
    }
    // The variety can only be one saved in Conocimiento — see src/lib/varieties.ts.
    const varietyEntry = await findVariety(varietyKey);
    if (!varietyEntry) throw new Error("Elegí una variedad guardada en Conocimiento.");
    // The region can only be one saved in Conocimiento — see src/lib/regions.ts.
    const region = regionKey ? await findRegion(regionKey) : null;
    if (regionKey && !region) throw new Error("Elegí una región guardada en Conocimiento.");

    // The barrel model, from the «Conocé tu barrica» library: staff know it when they buy it.
    const model = modelId ? await findBarrelModel(modelId) : null;
    if (modelId && !model) throw new Error("Elegí un modelo de barrica de la biblioteca.");

    // Everything validated: now the client (created here if new) and its customer record.
    const actor: Actor = { type: "staff", id: session.userId, name: session.name };
    let clientId: string | null = null;
    if (clientChoice) {
      const client = clientChoice === NEW_CLIENT
        ? await createOwner(newClient, actor)
        : await prisma.owner.findUniqueOrThrow({ where: { id: clientChoice } });
      clientId = client.id;
      customerId = await customerForClient(client, session.userId);
    }

    const project = await prisma.$transaction(async (tx) => {
      const created = await tx.wineProject.create({
        data: {
          customerId,
          name,
          variety: varietyEntry.title,
          varietyKnowledgeKey: varietyEntry.key,
          vintage: vintageRaw ? Number(vintageRaw) : null,
          origin: region ? regionLabel(region) : null,
          originKnowledgeKey: region?.key ?? null,
          // Bought, not filled yet: no start date until the «Llenado» operation is logged
          // (src/lib/actions/operations.ts), which starts the aging.
          status: "planning",
          createdById: session.userId,
          barrels: {
            create: {
              number: barrelNumber,
              status: "empty",
              ...(model
                ? { cooperageId: model.cooperageId, barrelModelId: model.id, identificationStatus: "verified", identificationSource: "manual", identificationNote: "Modelo elegido al crear la barrica." }
                : {}),
            },
          },
          stages: {
            create: [
              { name: "Llenado", sortOrder: 0 },
              { name: "Crianza", sortOrder: 1 },
              { name: "Embotellado", sortOrder: 2 },
            ],
          },
        },
        include: { barrels: { select: { id: true } } },
      });
      // The first wine of a new barrel: link it to the barrel so it stays in the barrel's history.
      return tx.wineProject.update({ where: { id: created.id }, data: { barrelId: created.barrels[0].id } });
    });

    const barrelId = await primaryBarrelId(project.id);
    let query = "";
    if (barrelId && (clientId || ownerChoice)) {
      // Client first (the charges are billed to them), then the first year's charges.
      const ownerId = clientId
        ?? (ownerChoice === OWNER_FROM_CUSTOMER && customer
          ? (await createOwner({ name: customer.name, email: customer.email, phone: customer.phone }, actor)).id
          : ownerChoice);
      await assignOwner(ownerId, barrelId, {}, actor);
      if (can(session.role, "charge")) query = autoChargesQuery(await applyAutoChargesSafely(project.id, actor));
    }

    revalidatePath("/dashboard/barrels", "layout");
    revalidatePath("/dashboard/owners", "layout");
    revalidatePath("/dashboard/finanzas", "layout");
    // creada=1: the barrel page offers the next step (PIN link for the owners, by WhatsApp).
    redirect(barrelId ? `${barrelPath(barrelId)}${query ? `${query}&creada=1` : "?creada=1"}` : "/dashboard/barrels");
  });
}
