import type { Role } from "@/lib/enums";

/**
 * Finance permissions per staff role — the single place to change who may do what.
 * Customers never get any of these: they only reach their own data through the PIN step-up
 * (src/lib/actions/account.ts).
 *
 * Decision (documented in docs/finanzas.md): Dirección (owner_admin) does everything. Comercial
 * can look, create charges and payment requests, and REGISTER payments — which stay "pending"
 * until Dirección confirms them. Enología has no access to finances.
 */
export const FINANCE_PERMISSIONS = [
  "view",
  "catalog",
  "charge",
  "request",
  "payment.register",
  "payment.confirm",
  "cancel",
  "reverse",
  "export",
  "audit",
] as const;
export type FinancePermission = (typeof FINANCE_PERMISSIONS)[number];

const BY_ROLE: Record<Role, readonly FinancePermission[]> = {
  owner_admin: FINANCE_PERMISSIONS,
  comercial: ["view", "charge", "request", "payment.register"],
  enologo: [],
  customer: [],
};

export function can(role: string | undefined | null, permission: FinancePermission): boolean {
  return Boolean(role && (BY_ROLE as Record<string, readonly FinancePermission[]>)[role]?.includes(permission));
}

export function financePermissionsOf(role: string | undefined | null): FinancePermission[] {
  return FINANCE_PERMISSIONS.filter((p) => can(role, p));
}
