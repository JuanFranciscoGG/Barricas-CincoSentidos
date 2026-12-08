import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getSession, type SessionData } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { isStaff, type Role } from "@/lib/enums";
import { sessionMatchesPassword } from "@/lib/staff-session-check";

/**
 * Gates the winery staff admin area only. Customers never authenticate —
 * they reach their barrel through its unique, unguessable public URL (see
 * src/app/wine/[token]) instead. See src/proxy.ts for the route-level gate.
 *
 * The cookie alone is not trusted: the user is re-read from the database on
 * every request (once per render, via cache), so deleting a staff account or
 * changing its role takes effect immediately instead of when the cookie expires.
 * Since the 2026-12 audit (AUTH-01) the session is also bound to the password it
 * was opened with: changing or disabling a password ends every open session.
 */
const currentStaffUser = cache(async (userId: string) =>
  prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, name: true, passwordHash: true } })
);

/** The staff user behind this session, or null when the session is missing, stale or not staff. */
export async function currentStaff(session: SessionData) {
  if (!session.userId) return null;
  const user = await currentStaffUser(session.userId);
  if (!user || !isStaff(user.role) || !sessionMatchesPassword(session.pwf, user.passwordHash)) return null;
  return { id: user.id, role: user.role as Role, name: user.name };
}

export async function requireStaffSession() {
  const session = await getSession();
  if (!session.userId || !session.role) redirect("/login");
  const user = await currentStaff(session);
  if (!user) redirect("/login");
  // The database is the source of truth for the role (and the name shown in the header).
  session.role = user.role;
  session.name = user.name;
  return session as Required<Pick<typeof session, "userId" | "role" | "name">> & typeof session;
}

/** Owner management (PINs, activation, gifting history) is restricted to Dirección. */
export async function requireAdminSession() {
  const session = await requireStaffSession();
  if (session.role !== "owner_admin") redirect("/dashboard");
  return session;
}

/** Non-redirecting check for route handlers: a valid staff session backed by a current staff user. */
export async function hasStaffAccess(): Promise<boolean> {
  return Boolean(await currentStaff(await getSession()));
}
