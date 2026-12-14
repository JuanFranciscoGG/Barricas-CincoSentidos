"use server";

import { revalidatePath } from "next/cache";
import { requireAdminSession, requireStaffSession } from "@/lib/auth-guard";
import { getSession } from "@/lib/session";
import { passwordFingerprint } from "@/lib/staff-session-check";
import { formErrorMessage, type FormState } from "@/lib/form-state";
import {
  changeOwnPassword,
  createStaffUser,
  disableStaffUser,
  setStaffPassword,
  StaffUserError,
  updateStaffUser,
} from "@/lib/staff-users";

export interface UserFormState extends FormState {
  ok?: boolean;
}

const text = (fd: FormData, key: string, max = 300) => String(fd.get(key) ?? "").slice(0, max);

/**
 * Every user-management action re-checks the session on the server: only an Administrador gets
 * past requireAdminSession (hiding the screen is not the protection). The actor is the user read
 * from the database, never something sent by the form.
 */
async function asAdmin(fn: (actor: { type: "staff"; id: string; name: string }) => Promise<void>, notice: string): Promise<UserFormState> {
  const session = await requireAdminSession();
  try {
    await fn({ type: "staff", id: session.userId, name: session.name });
  } catch (e) {
    return { error: e instanceof StaffUserError ? e.message : formErrorMessage(e) };
  }
  revalidatePath("/dashboard/usuarios");
  return { ok: true, notice };
}

function confirmedPassword(fd: FormData) {
  const password = text(fd, "password", 200);
  if (password !== text(fd, "password2", 200)) throw new StaffUserError("Las contraseñas no coinciden.");
  return password;
}

export async function createStaffUserAction(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  return asAdmin(async (actor) => {
    await createStaffUser({ login: text(fd, "login"), name: text(fd, "name"), role: text(fd, "role", 40), password: confirmedPassword(fd) }, actor);
  }, "Usuario creado. Pasale el usuario y la contraseña por un canal privado; puede cambiarla desde «Mi contraseña».");
}

export async function updateStaffUserAction(userId: string, _prev: UserFormState, fd: FormData): Promise<UserFormState> {
  return asAdmin((actor) => updateStaffUser(userId, { name: text(fd, "name"), role: text(fd, "role", 40) }, actor), "Cambios guardados. El puesto nuevo rige desde su próxima acción.");
}

export async function setStaffPasswordAction(userId: string, _prev: UserFormState, fd: FormData): Promise<UserFormState> {
  return asAdmin((actor) => setStaffPassword(userId, confirmedPassword(fd), actor), "Contraseña nueva guardada. Se cerraron sus sesiones abiertas.");
}

export async function disableStaffUserAction(userId: string): Promise<UserFormState> {
  return asAdmin((actor) => disableStaffUser(userId, actor), "Usuario bloqueado. Se cerraron sus sesiones abiertas.");
}

/** Any staff member: change your own password. Keeps this session open (it is re-bound to the new password). */
export async function changeOwnPasswordAction(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  const staff = await requireStaffSession();
  try {
    const next = text(fd, "password", 200);
    if (next !== text(fd, "password2", 200)) throw new StaffUserError("Las contraseñas nuevas no coinciden.");
    const passwordHash = await changeOwnPassword(staff.userId, text(fd, "current", 200), next);
    // Other sessions of this user (another browser) end; this one is re-bound to the new password.
    const session = await getSession();
    session.pwf = passwordFingerprint(passwordHash);
    await session.save();
  } catch (e) {
    return { error: e instanceof StaffUserError ? e.message : formErrorMessage(e) };
  }
  return { ok: true, notice: "Contraseña cambiada. Tus otras sesiones abiertas se cerraron." };
}
