import { requireStaffSession } from "@/lib/auth-guard";
import { Card } from "@/components/ui/Card";
import { OwnPasswordForm } from "@/components/users/UserForms";
import { changeOwnPasswordAction } from "@/lib/actions/staff-users";

export default async function OwnPasswordPage() {
  await requireStaffSession();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-medium">Mi contraseña</h1>
        <p className="text-sm text-ink-soft mt-1 max-w-2xl">
          Si un Administrador te creó el usuario o te restableció la contraseña, cambiala acá por una que solo sepas vos.
        </p>
      </div>
      <Card className="max-w-lg">
        <OwnPasswordForm action={changeOwnPasswordAction} />
      </Card>
    </div>
  );
}
