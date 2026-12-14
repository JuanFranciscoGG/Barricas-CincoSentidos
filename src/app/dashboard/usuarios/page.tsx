import { requireAdminSession } from "@/lib/auth-guard";
import { listStaffUsers } from "@/lib/staff-users";
import { ROLE_LABELS } from "@/lib/enums";
import { Card, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { CreateUserForm, DisableUserButton, EditUserForm, SetPasswordForm } from "@/components/users/UserForms";
import {
  createStaffUserAction,
  disableStaffUserAction,
  setStaffPasswordAction,
  updateStaffUserAction,
} from "@/lib/actions/staff-users";

/**
 * Administrador only: the team's logins. Creating, editing, blocking and resetting passwords all
 * go through src/lib/staff-users.ts, which enforces the rules (see that file).
 */
export default async function UsersPage() {
  const session = await requireAdminSession();
  const users = await listStaffUsers();

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-medium">Usuarios del equipo</h1>
        <p className="text-sm text-ink-soft mt-1 max-w-3xl">
          Quiénes entran al panel. El <strong>Administrador</strong> ve y maneja todo, incluidos los usuarios. El{" "}
          <strong>Encargado de barricas</strong> trabaja con barricas, operaciones y Conocimiento, sin clientes, PIN, finanzas ni usuarios.
          Los clientes no tienen usuario: entran a su barrica con el PIN.
        </p>
      </div>

      <details className="group">
        <summary className="cursor-pointer text-[0.7rem] uppercase tracking-[0.16em] text-ink-soft hover:text-brass-strong underline underline-offset-4 font-[family-name:var(--font-archivo)] w-fit">
          Nuevo usuario
        </summary>
        <Card className="mt-3 max-w-2xl">
          <CreateUserForm action={createStaffUserAction} />
        </Card>
      </details>

      <div className="flex flex-col gap-4">
        {users.map((u) => {
          const isSelf = u.id === session.userId;
          return (
            <Card key={u.id} className={u.disabled ? "opacity-70" : undefined}>
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <CardTitle>
                    {u.name}
                    {isSelf && <span className="ml-2 text-xs font-normal text-ink-faint">(vos)</span>}
                  </CardTitle>
                  <span className="block text-sm text-ink-faint font-mono">{u.email}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone="neutral">{ROLE_LABELS[u.role]}</Badge>
                  {u.disabled ? <Badge tone="high">Bloqueado</Badge> : <Badge tone="low">Activo</Badge>}
                </div>
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-brass-strong underline underline-offset-4 w-fit">Administrar</summary>
                <div className="mt-4 flex flex-col gap-6">
                  <EditUserForm action={updateStaffUserAction.bind(null, u.id)} userId={u.id} name={u.name} role={u.role} isSelf={isSelf} />
                  {!isSelf && (
                    <div className="flex flex-col gap-2 border-t border-line pt-4">
                      <h3 className="text-sm font-medium">{u.disabled ? "Desbloquear con una contraseña nueva" : "Restablecer contraseña"}</h3>
                      <p className="text-xs text-ink-faint">Cierra sus sesiones abiertas. Pasale la contraseña por un canal privado.</p>
                      <SetPasswordForm action={setStaffPasswordAction.bind(null, u.id)} userId={u.id} label={u.disabled ? "Desbloquear" : "Guardar contraseña"} />
                    </div>
                  )}
                  {!isSelf && !u.disabled && (
                    <div className="border-t border-line pt-4">
                      <DisableUserButton action={disableStaffUserAction.bind(null, u.id)} name={u.name} />
                    </div>
                  )}
                  {isSelf && <p className="text-xs text-ink-faint border-t border-line pt-4">Tu propia contraseña la cambiás desde «Mi contraseña», arriba a la derecha.</p>}
                </div>
              </details>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
