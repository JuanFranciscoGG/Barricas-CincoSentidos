"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef } from "react";
import type { FormState } from "@/lib/form-state";
import { Button } from "@/components/ui/Button";

type Action = (prev: FormState, fd: FormData) => Promise<FormState>;

const PendingContext = createContext(false);

/**
 * A form whose server action returns a FormState. Errors show inline, and the
 * fields keep what was typed (the submit goes through a transition, so React
 * does not reset the form). Use <SubmitButton> inside it for the busy state.
 */
export function ActionForm({
  action,
  className,
  children,
  id,
  resetOnSuccess = false,
}: {
  action: Action;
  id?: string;
  className?: string;
  children: React.ReactNode;
  /** Empty the fields after a successful save (create forms that stay on the page). */
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state.notice && !state.error) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <form
      ref={ref}
      id={id}
      className={className}
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        // Include the clicked button's name/value (forms with several submit buttons).
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const fd = new FormData(e.currentTarget, submitter);
        startTransition(() => formAction(fd));
      }}
    >
      <PendingContext.Provider value={pending}>{children}</PendingContext.Provider>
      {state.error && (
        <p role="alert" className="text-sm text-sev-high bg-sev-high-bg px-3 py-2">
          {state.error}
        </p>
      )}
      {state.notice && !state.error && (
        <p role="status" className="text-sm text-sev-low bg-sev-low-bg px-3 py-2">
          {state.notice}
        </p>
      )}
    </form>
  );
}

/** Submit button that disables itself and says so while the form is being sent. */
export function SubmitButton({ children, pendingLabel = "Guardando…", ...props }: React.ComponentProps<typeof Button> & { pendingLabel?: string }) {
  const pending = useContext(PendingContext);
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending ? pendingLabel : children}
    </Button>
  );
}
