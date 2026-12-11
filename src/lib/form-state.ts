import { unstable_rethrow } from "next/navigation";

/**
 * Result of a form server action used with <ActionForm>: instead of throwing
 * (which replaced the whole page with an error screen and lost what was typed),
 * a validation problem comes back as a message shown above the button.
 */
export interface FormState {
  error?: string;
  notice?: string;
}

// Database unique constraints → what the person should read.
const UNIQUE_MESSAGES: Record<string, string> = {
  Customer_email_key: "Ya existe un cliente con ese email.",
  User_email_key: "Ya existe un usuario con ese email.",
  Barrel_number_key: "Ya existe una barrica con ese número.",
  OperationType_name_key: "Ya existe un tipo de operación con ese nombre.",
  KnowledgeTopic_key_key: "Ya existe una categoría con ese nombre.",
  KnowledgeEntry_key_key: "Ya existe una entrada con esa clave.",
};

/** Message safe to show for an error thrown inside a form action. */
export function formErrorMessage(e: unknown): string {
  if (e && typeof e === "object" && "code" in e && (e as { code?: string }).code === "P2002") {
    const text = e instanceof Error ? e.message : "";
    const hit = Object.keys(UNIQUE_MESSAGES).find((k) => text.includes(k));
    return hit ? UNIQUE_MESSAGES[hit] : "Ya existe un registro con esos datos.";
  }
  // Plain `new Error("…")` is the convention for validation messages written for staff.
  // Anything else (database, network, bugs) is logged and shown generically.
  if (e instanceof Error && e.constructor === Error && e.message) return e.message;
  console.error("form action failed", e instanceof Error ? e.message : "unknown error");
  return "No se pudo guardar. Probá de nuevo.";
}

/** Runs a form action body; redirects/notFound pass through, errors become a FormState. */
export async function guardForm(fn: () => Promise<void | FormState>): Promise<FormState> {
  try {
    return (await fn()) ?? {};
  } catch (e) {
    unstable_rethrow(e);
    return { error: formErrorMessage(e) };
  }
}
