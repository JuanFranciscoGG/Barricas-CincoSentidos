// Staff logins managed from the panel (/dashboard/usuarios). Only an Administrador (role
// owner_admin) may call the mutating functions — the server actions check that; these functions
// enforce the data rules so no caller can break them:
//   - passwords: 12–72 characters (bcrypt ignores anything past 72 bytes), never logged or audited;
//   - nobody can lock themself out, and there is always at least one active Administrador;
//   - a staff login never takes over a customer login;
//   - disabling or resetting a password ends every open session of that user on its next request
//     (sessions are bound to the password hash: src/lib/staff-session-check.ts);
//   - a role change takes effect on the next request (the role is re-read from the database).
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { isStaff, STAFF_ROLES, type Role } from "@/lib/enums";
import { audit, type Actor } from "@/lib/owners/service";
import { DISABLED_HASH_PREFIX, isDisabledHash } from "@/lib/staff-disabled";

export class StaffUserError extends Error {}

/** The two jobs offered when creating a login (Comercial stays valid for existing logins). */
export const ASSIGNABLE_ROLES: Role[] = ["owner_admin", "enologo"];

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX_BYTES = 72;
const ROUNDS = 10;

export function normalizeLogin(raw: string): string {
  const login = raw.trim().toLowerCase();
  if (login.length < 3 || login.length > 254) throw new StaffUserError("El usuario tiene que tener entre 3 y 254 caracteres.");
  if (!/^[a-z0-9._@+-]+$/.test(login)) throw new StaffUserError("El usuario solo puede tener letras sin tilde, números y . _ @ + -");
  return login;
}

export function checkPassword(password: string, login: string) {
  if (password.length < PASSWORD_MIN) throw new StaffUserError(`La contraseña tiene que tener al menos ${PASSWORD_MIN} caracteres.`);
  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) throw new StaffUserError("La contraseña es demasiado larga (máximo 72 caracteres).");
  if (/^(.)\1+$/.test(password)) throw new StaffUserError("La contraseña no puede ser un mismo carácter repetido.");
  const lower = password.toLowerCase();
  if (lower.includes(login.split("@")[0]) || lower.includes("cincosentidos") || lower.includes("cinco-sentidos") || lower.includes("barrica")) {
    throw new StaffUserError("La contraseña no puede contener el usuario, «Cinco Sentidos» ni «barrica».");
  }
}

function cleanName(raw: string) {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) throw new StaffUserError("El nombre tiene que tener entre 2 y 80 caracteres.");
  return name;
}

function checkRole(role: string, allowed: readonly string[] = ASSIGNABLE_ROLES): Role {
  if (!allowed.includes(role)) throw new StaffUserError("Elegí un puesto válido.");
  return role as Role;
}

const hash = (password: string) => bcrypt.hash(password, ROUNDS);
const disabledHash = async () => `${DISABLED_HASH_PREFIX}${await bcrypt.hash(randomBytes(32).toString("hex"), ROUNDS)}`;

async function staffOrThrow(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !isStaff(user.role)) throw new StaffUserError("No existe ese usuario del equipo.");
  return user;
}

async function activeAdminsExcept(userId: string) {
  const admins = await prisma.user.findMany({ where: { role: "owner_admin", id: { not: userId } }, select: { passwordHash: true } });
  return admins.filter((a) => !isDisabledHash(a.passwordHash)).length;
}

export async function listStaffUsers() {
  const users = await prisma.user.findMany({
    where: { role: { in: STAFF_ROLES } },
    orderBy: [{ createdAt: "asc" }],
    select: { id: true, email: true, name: true, role: true, createdAt: true, passwordHash: true },
  });
  return users.map(({ passwordHash, ...u }) => ({ ...u, role: u.role as Role, disabled: isDisabledHash(passwordHash) }));
}

export async function createStaffUser(input: { login: string; name: string; role: string; password: string }, actor: Actor) {
  const login = normalizeLogin(input.login);
  const name = cleanName(input.name);
  const role = checkRole(input.role);
  checkPassword(input.password, login);
  if (await prisma.user.findUnique({ where: { email: login }, select: { id: true } })) {
    throw new StaffUserError("Ya existe un usuario con ese nombre. Elegí otro.");
  }
  const user = await prisma.user.create({ data: { email: login, name, role, passwordHash: await hash(input.password) }, select: { id: true } });
  await audit(actor, "staff.user_created", { type: "User", id: user.id }, { login, role });
  return user;
}

export async function updateStaffUser(userId: string, input: { name: string; role: string }, actor: Actor) {
  const user = await staffOrThrow(userId);
  const name = cleanName(input.name);
  // A login that is still «Comercial» may keep it; new assignments are the two jobs.
  const role = checkRole(input.role, user.role === "comercial" ? [...ASSIGNABLE_ROLES, "comercial"] : ASSIGNABLE_ROLES);
  if (user.role === "owner_admin" && role !== "owner_admin") {
    if (userId === actor.id) throw new StaffUserError("No podés quitarte a vos mismo el puesto de Administrador.");
    if ((await activeAdminsExcept(userId)) === 0) throw new StaffUserError("Tiene que quedar al menos un Administrador activo.");
  }
  await prisma.user.update({ where: { id: userId }, data: { name, role } });
  await audit(actor, "staff.user_updated", { type: "User", id: userId }, { role, previousRole: user.role, renamed: name !== user.name });
}

/** Sets a new password (also re-enables a disabled login). Ends that user's open sessions. */
export async function setStaffPassword(userId: string, password: string, actor: Actor) {
  const user = await staffOrThrow(userId);
  checkPassword(password, user.email);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hash(password) } });
  await audit(actor, isDisabledHash(user.passwordHash) ? "staff.user_enabled" : "staff.password_reset", { type: "User", id: userId });
}

/** Blocks a login: its row stays (history refers to it) and every open session ends. */
export async function disableStaffUser(userId: string, actor: Actor) {
  const user = await staffOrThrow(userId);
  if (userId === actor.id) throw new StaffUserError("No podés bloquear tu propio usuario.");
  if (isDisabledHash(user.passwordHash)) throw new StaffUserError("Ese usuario ya está bloqueado.");
  if (user.role === "owner_admin" && (await activeAdminsExcept(userId)) === 0) throw new StaffUserError("Tiene que quedar al menos un Administrador activo.");
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await disabledHash() } });
  await audit(actor, "staff.user_disabled", { type: "User", id: userId });
}

// Wrong current passwords when changing your own: same idea as the login guard (counted in the
// audit log, so it holds across server instances).
const OWN_WINDOW_MS = 15 * 60 * 1000;
const OWN_MAX_FAILURES = 5;

/** Any staff member changes their own password, proving the current one. Returns the new hash. */
export async function changeOwnPassword(userId: string, current: string, next: string) {
  const user = await staffOrThrow(userId);
  const failures = await prisma.auditLog.count({
    where: { action: "staff.own_password_failed", targetType: "User", targetId: userId, createdAt: { gt: new Date(Date.now() - OWN_WINDOW_MS) } },
  });
  if (failures >= OWN_MAX_FAILURES) throw new StaffUserError("Demasiados intentos. Esperá unos minutos antes de volver a probar.");
  if (isDisabledHash(user.passwordHash) || !(await bcrypt.compare(current.slice(0, 200), user.passwordHash))) {
    await audit({ type: "staff", id: userId, name: user.name }, "staff.own_password_failed", { type: "User", id: userId });
    throw new StaffUserError("La contraseña actual no es correcta.");
  }
  if (current === next) throw new StaffUserError("La contraseña nueva tiene que ser distinta de la actual.");
  checkPassword(next, user.email);
  const passwordHash = await hash(next);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  await audit({ type: "staff", id: userId, name: user.name }, "staff.own_password_changed", { type: "User", id: userId });
  return passwordHash;
}
