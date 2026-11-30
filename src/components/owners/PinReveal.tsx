"use client";

import { useEffect, useState, useTransition } from "react";
import { revealBarrelPinAction } from "@/lib/actions/owners-admin";

/**
 * "Ver PIN" for Dirección. The PIN is fetched from the server only on click
 * (each look-up is audit-logged) and hidden again after 30 seconds.
 */
export function PinReveal({ barrelId, size = "sm" }: { barrelId: string; size?: "sm" | "md" }) {
  const [shown, setShown] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!shown) return;
    const t = window.setTimeout(() => setShown(null), 30_000);
    return () => clearTimeout(t);
  }, [shown]);

  function reveal() {
    start(async () => {
      const r = await revealBarrelPinAction(barrelId);
      setShown(r.ok ? r.pin : r.message);
    });
  }

  const isPin = shown !== null && /^\d{6}$/.test(shown);
  return (
    <span className="inline-flex items-center gap-2">
      {shown !== null ? (
        <>
          <span className={isPin ? `font-mono font-semibold tracking-[0.25em] text-ink ${size === "md" ? "text-xl" : "text-sm"}` : "text-xs text-ink-soft max-w-[16rem]"}>
            {shown}
          </span>
          <button type="button" onClick={() => setShown(null)} className="text-xs text-ink-faint underline underline-offset-2 hover:text-ink">
            Ocultar
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={reveal}
          disabled={pending}
          className="inline-flex items-center border border-line px-2.5 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-ink-soft hover:border-brass hover:text-brass-strong disabled:opacity-60 font-[family-name:var(--font-archivo)]"
        >
          {pending ? "…" : "Ver PIN"}
        </button>
      )}
    </span>
  );
}
