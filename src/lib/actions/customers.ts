"use server";

import { guardForm, type FormState } from "@/lib/form-state";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdminSession, requireStaffSession } from "@/lib/auth-guard";
import { deleteCustomerIfUnused } from "@/lib/customer-delete";

export async function createCustomer(_prev: FormState, formData: FormData): Promise<FormState> {
  return guardForm(async () => {
    const session = await requireStaffSession();

    const name = String(formData.get("name") || "").trim();
    const email = String(formData.get("email") || "").trim().toLowerCase();
    const phone = String(formData.get("phone") || "") || null;
    const country = String(formData.get("country") || "") || null;

    if (!name || !email) throw new Error("Nombre y email son obligatorios.");

    const customer = await prisma.customer.create({
      data: { name, email, phone, country, createdById: session.userId },
    });

    revalidatePath("/dashboard/customers");
    // Most new customers buy a barrel right away: land on its form. A customer joining an existing
    // barrel as co-owner skips it (the barrel's owners are managed from that barrel).
    redirect(formData.get("next") === "only" ? `/dashboard/customers/${customer.id}?alta=coduenio` : `/dashboard/customers/${customer.id}?alta=barrica#nueva-barrica`);
  });
}

export async function updateCustomer(_prev: FormState, formData: FormData): Promise<FormState> {
  return guardForm(async () => {
    await requireStaffSession();

    const id = String(formData.get("id") || "");
    const name = String(formData.get("name") || "").trim();
    const email = String(formData.get("email") || "").trim().toLowerCase();
    const phone = String(formData.get("phone") || "").trim() || null;
    const country = String(formData.get("country") || "").trim() || null;
    const notes = String(formData.get("notes") || "").trim() || null;

    if (!id) throw new Error("Cliente inválido.");
    if (!name || !email) throw new Error("Nombre y email son obligatorios.");

    const taken = await prisma.customer.findFirst({
      where: { email, NOT: { id } },
      select: { id: true },
    });
    if (taken) throw new Error("Ya existe otro cliente con ese email.");

    await prisma.customer.update({
      where: { id },
      data: { name, email, phone, country, notes },
    });

    revalidatePath("/dashboard/customers");
    revalidatePath(`/dashboard/customers/${id}`);
    redirect(`/dashboard/customers/${id}`);
  });
}

export async function deleteCustomer(formData: FormData) {
  // Audit 2026-12 (DATA-01): Dirección only, and never a customer with wine history.
  const session = await requireAdminSession();
  const id = String(formData.get("id") || "");
  await deleteCustomerIfUnused(id, { type: "staff", id: session.userId, name: session.name });
  revalidatePath("/dashboard/customers");
  redirect("/dashboard/customers");
}
