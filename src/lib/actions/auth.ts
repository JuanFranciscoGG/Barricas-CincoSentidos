"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { DUMMY_PASSWORD_HASH, verifyPassword } from "@/lib/password";
import { isStaff, type Role } from "@/lib/enums";
import { audit } from "@/lib/owners/service";
import { passwordFingerprint } from "@/lib/staff-session-check";

export interface LoginState {
  error?: string;
}

// Brute-force guard for the staff login. Counted in the database (AuditLog), so
// it holds across server instances. Keyed by a hash of the email: the log never
// stores which address was tried.
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILURES = 10;
const LOCKED = "Demasiados intentos. Esperá unos minutos antes de volver a probar.";

const emailKey = (email: string) => createHash("sha256").update(`login:${email}`).digest("hex");

/** Only same-site paths: rejects `//host` and `/\host`, which browsers treat as another origin. */
function safeNext(next: string) {
  return /^\/(?![/\\])/.test(next) ? next : "/dashboard";
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  const password = String(formData.get("password") ?? "").slice(0, 200);
  const next = String(formData.get("next") ?? "");

  if (!email || !password) {
    return { error: "Ingresá tu email y contraseña." };
  }

  const key = emailKey(email);
  const recentFailures = await prisma.auditLog.count({
    where: { action: "staff.login_failed", targetType: "LoginEmail", targetId: key, createdAt: { gt: new Date(Date.now() - LOGIN_WINDOW_MS) } },
  });
  if (recentFailures >= MAX_LOGIN_FAILURES) return { error: LOCKED };

  const user = await prisma.user.findUnique({ where: { email } });
  // Always run one bcrypt comparison so the response time does not reveal whether the email exists.
  const valid = user ? await verifyPassword(password, user.passwordHash) : (await verifyPassword(password, DUMMY_PASSWORD_HASH), false);
  if (!user || !valid) {
    await audit({ type: "system" }, "staff.login_failed", { type: "LoginEmail", id: key }).catch(() => {});
    return { error: "Email o contraseña incorrectos." };
  }

  if (!isStaff(user.role)) {
    return { error: "Esta cuenta no tiene acceso al panel interno." };
  }

  const session = await getSession();
  session.userId = user.id;
  session.role = user.role as Role;
  session.name = user.name;
  session.pwf = passwordFingerprint(user.passwordHash);
  await session.save();
  await audit({ type: "staff", id: user.id, name: user.name }, "staff.login").catch(() => {});

  redirect(safeNext(next));
}

export async function logout() {
  const session = await getSession();
  session.destroy();
  redirect("/login");
}
