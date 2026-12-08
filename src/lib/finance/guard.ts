import "server-only";
import { redirect } from "next/navigation";
import { requireStaffSession } from "@/lib/auth-guard";
import { can, financePermissionsOf, type FinancePermission } from "./permissions";

/** Page-level gate for the finance section: staff session + the given finance permission. */
export async function requireFinance(permission: FinancePermission = "view") {
  const session = await requireStaffSession();
  if (!can(session.role, permission)) redirect(can(session.role, "view") ? "/dashboard/finanzas" : "/dashboard");
  return { ...session, perms: new Set(financePermissionsOf(session.role)) };
}
