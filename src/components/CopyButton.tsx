"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";

export function CopyButton({
  text,
  label = "Copiar URL",
  copiedLabel = "¡Copiada!",
  variant = "secondary",
  size = "sm",
  iconOnly = false,
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  /** Small square icon button (the label becomes its accessible name / tooltip). */
  iconOnly?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable (e.g. non-secure context) — nothing to do.
    }
  }

  if (iconOnly) {
    return (
      <button
        type="button"
        onClick={handleCopy}
        aria-label={copied ? copiedLabel : label}
        title={copied ? copiedLabel : label}
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center border transition-colors ${
          copied ? "border-sev-low text-sev-low bg-sev-low-bg" : "border-line text-ink-soft hover:border-brass hover:text-brass-strong"
        }`}
      >
        {copied ? (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M3 8.5l3.2 3L13 4.5" />
          </svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <rect x="5" y="5" width="8.5" height="8.5" />
            <path d="M3 10.5H2.5V2.5h8V3" />
          </svg>
        )}
      </button>
    );
  }

  return (
    <Button type="button" variant={variant} size={size} onClick={handleCopy}>
      {copied ? copiedLabel : label}
    </Button>
  );
}
