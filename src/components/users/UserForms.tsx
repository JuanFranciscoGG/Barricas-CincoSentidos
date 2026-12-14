"use client";

import { useActionState, useTransition, useState } from "react";
import { Field, Input, Select } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import type { UserFormState } from "@/lib/actions/staff-users";

type Action = (prev: UserFormState, fd: FormData) => Promise<UserFormState>;
const initial: UserFormState = {};

export const ROLE_OPTIONS = [
  { value: "owner_admin", label: "Administrador", hint: "Todo: barricas, clientes, PIN, finanzas y usuarios." },
  { value: "enologo", label: "Encargado de barricas", hint: "Barricas, operaciones y Conocimiento. No ve clientes, PIN, finanzas ni usuarios." },
];

function Feedback({ state }: { state: UserFormState }) {
  if (state.error) return <p role="alert" className="text-sm text-sev-high bg-sev-high-bg px-3 py-2">{state.error}</p>;
  if (state.notice) return <p role="status" className="text-sm text-sev-low bg-sev-low-bg px-3 py-2">{state.notice}</p>;
  return null;
}

function PasswordFields({ idPrefix, label = "Contraseña" }: { idPrefix: string; label?: string }) {
  return (
    <>
      <Field label={label} htmlFor={`${idPrefix}-pw`} hint="Mínimo 12 caracteres. Mejor una frase de varias palabras.">
        <Input id={`${idPrefix}-pw`} name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" />
      </Field>
      <Field label="Repetila" htmlFor={`${idPrefix}-pw2`}>
        <Input id={`${idPrefix}-pw2`} name="password2" type="password" required minLength={12} maxLength={72} autoComplete="new-password" />
      </Field>
    </>
  );
}

export function CreateUserForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, initial);
  const [role, setRole] = useState("enologo");
  return (
    // key: a successful create clears the fields (passwords never stay in the form).
    <form key={state.ok ? state.notice : "form"} action={formAction} className="grid gap-4 sm:grid-cols-2" autoComplete="off">
      <Field label="Usuario" htmlFor="nu-login" hint="Con el que entra. Puede ser su email o un nombre simple, sin espacios.">
        <Input id="nu-login" name="login" required minLength={3} maxLength={254} autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </Field>
      <Field label="Nombre completo" htmlFor="nu-name">
        <Input id="nu-name" name="name" required minLength={2} maxLength={80} autoComplete="off" />
      </Field>
      <Field label="Puesto" htmlFor="nu-role" hint={ROLE_OPTIONS.find((r) => r.value === role)?.hint}>
        <Select id="nu-role" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
          {ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </Select>
      </Field>
      <div className="hidden sm:block" />
      <PasswordFields idPrefix="nu" label="Contraseña inicial" />
      <div className="sm:col-span-2 flex flex-col gap-2">
        <Feedback state={state} />
        <div><Button type="submit" disabled={pending}>{pending ? "Creando…" : "Crear usuario"}</Button></div>
      </div>
    </form>
  );
}

export function EditUserForm({ action, userId, name, role, isSelf }: { action: Action; userId: string; name: string; role: string; isSelf: boolean }) {
  const [state, formAction, pending] = useActionState(action, initial);
  const options = role === "comercial" ? [...ROLE_OPTIONS, { value: "comercial", label: "Comercial", hint: "" }] : ROLE_OPTIONS;
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end">
      <Field label="Nombre" htmlFor={`eu-name-${userId}`}>
        <Input id={`eu-name-${userId}`} name="name" defaultValue={name} required minLength={2} maxLength={80} />
      </Field>
      <Field label="Puesto" htmlFor={`eu-role-${userId}`} hint={isSelf ? "No podés quitarte el puesto de Administrador." : undefined}>
        <Select id={`eu-role-${userId}`} name="role" defaultValue={role} disabled={isSelf && role === "owner_admin"}>
          {options.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </Select>
      </Field>
      {isSelf && role === "owner_admin" && <input type="hidden" name="role" value={role} />}
      <div><Button type="submit" size="sm" variant="secondary" disabled={pending}>{pending ? "Guardando…" : "Guardar"}</Button></div>
      <div className="sm:col-span-3"><Feedback state={state} /></div>
    </form>
  );
}

export function SetPasswordForm({ action, label, userId }: { action: Action; label: string; userId: string }) {
  const [state, formAction, pending] = useActionState(action, initial);
  return (
    <form key={state.ok ? state.notice : "form"} action={formAction} className="grid gap-3 sm:grid-cols-2 max-w-xl" autoComplete="off">
      <PasswordFields idPrefix={`sp-${userId}`} label="Contraseña nueva" />
      <div className="sm:col-span-2 flex flex-col gap-2">
        <Feedback state={state} />
        <div><Button type="submit" size="sm" variant="secondary" disabled={pending}>{pending ? "Guardando…" : label}</Button></div>
      </div>
    </form>
  );
}

export function DisableUserButton({ action, name }: { action: () => Promise<UserFormState>; name: string }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<UserFormState>({});
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button type="button" size="sm" variant="danger" disabled={pending} onClick={() => {
          if (confirm(`¿Bloquear a ${name}? No va a poder entrar y se cierran sus sesiones abiertas. Su historial queda.`)) start(async () => setState(await action()));
        }}>{pending ? "Bloqueando…" : "Bloquear usuario"}</Button>
      </div>
      <Feedback state={state} />
    </div>
  );
}

export function OwnPasswordForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, initial);
  return (
    <form key={state.ok ? state.notice : "form"} action={formAction} className="grid gap-4 max-w-md">
      <Field label="Contraseña actual" htmlFor="op-current">
        <Input id="op-current" name="current" type="password" required autoComplete="current-password" />
      </Field>
      <PasswordFields idPrefix="op" label="Contraseña nueva" />
      <Feedback state={state} />
      <div><Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Cambiar contraseña"}</Button></div>
    </form>
  );
}
