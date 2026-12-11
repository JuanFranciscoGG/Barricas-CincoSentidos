"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminSession } from "@/lib/auth-guard";
import { barrelPath } from "@/lib/admin-routes";
import { ProductionError, startNewProduction } from "@/lib/productions";
import type { EditState } from "@/lib/actions/project-edit";
import { applyAutoChargesSafely, autoChargesQuery } from "@/lib/finance/auto-charges";

/**
 * Starts a new wine in an existing barrel. Restricted to Dirección
 * (owner_admin), like the other barrel-level transitions (PIN, owners); all
 * input is validated again and the transition is atomic in
 * src/lib/productions.ts — nothing here relies on the form alone.
 */
export async function startNewProductionAction(barrelId: string, _prev: EditState, fd: FormData): Promise<EditState> {
  const session = await requireAdminSession();
  const raw: Record<string, FormDataEntryValue> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") raw[k] = v;

  let result: Awaited<ReturnType<typeof startNewProduction>>;
  try {
    result = await startNewProduction(barrelId, raw, { userId: session.userId, name: session.name });
  } catch (e) {
    if (e instanceof ProductionError) return { error: e.message, fieldErrors: e.fieldErrors };
    console.error("start production failed", e instanceof Error ? e.message : "unknown error");
    return { error: "No se pudo iniciar la nueva producción. Probá de nuevo." };
  }

  // The year's charges for the new wine (Dirección can always charge).
  const charges = await applyAutoChargesSafely(result.projectId, { type: "staff", id: session.userId, name: session.name });

  revalidatePath("/dashboard/barrels", "layout");
  revalidatePath("/dashboard/finanzas", "layout");
  revalidatePath(`/wine/${result.publicToken}`);
  redirect(`${barrelPath(result.barrelId)}${autoChargesQuery(charges)}&nueva=1`);
}
