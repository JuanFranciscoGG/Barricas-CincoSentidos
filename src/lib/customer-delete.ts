import { prisma } from "@/lib/prisma";
import { audit, type Actor } from "@/lib/owners/service";

/**
 * Audit 2026-12 (DATA-01): deleting a customer used to be open to EVERY staff role and removed, with
 * no audit entry, all of the customer's wine projects together with their physical barrels,
 * operations, photos, bottling records and stories — history the business keeps permanently
 * (a barrel outlives its wines). Barrels with owners, gifts, PIN links or finance records made the
 * same transaction fail with an unhandled database error.
 *
 * Now: only Dirección may delete (enforced by the caller), and only a customer with no wine
 * projects — i.e. one created by mistake. Anything with history is kept; the message says why.
 */
export class CustomerDeleteError extends Error {}

export async function deleteCustomerIfUnused(customerId: string, actor: Actor) {
  if (!customerId) throw new CustomerDeleteError("Cliente inválido.");
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true, name: true, _count: { select: { projects: true } } } });
  if (!customer) throw new CustomerDeleteError("El cliente ya no existe.");
  if (customer._count.projects > 0) {
    throw new CustomerDeleteError(
      `No se puede eliminar: tiene ${customer._count.projects} ${customer._count.projects === 1 ? "vino registrado" : "vinos registrados"} con su historial (barricas, operaciones, fotos, embotellado). Ese historial se conserva.`
    );
  }
  await prisma.$transaction([
    // Legacy customer-role logins (inert since customers have no accounts) would block the delete.
    prisma.user.deleteMany({ where: { customerId, role: "customer" } }),
    prisma.customer.delete({ where: { id: customerId } }),
  ]);
  await audit(actor, "customer.deleted", { type: "Customer", id: customerId });
}
