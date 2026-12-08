"use client";

import { useId, useMemo, useRef, useState } from "react";

export interface SearchOption {
  id: string;
  label: string;
  /** Extra searchable text shown in small print (e.g. email or barrels). */
  hint?: string;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * A dropdown you can also type into: typing filters the options (accents and case ignored, any word
 * order), arrows + Enter pick one, and the ▾ button lists them all like a normal select.
 */
export function SearchSelect({
  id,
  options,
  value,
  onChange,
  placeholder = "Escribí para buscar…",
  disabled,
  emptyText = "Sin resultados",
}: {
  id: string;
  options: SearchOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  disabled?: boolean;
  emptyText?: string;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // null = not typing: the input shows the selected option's label.
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = options.find((o) => o.id === value) ?? null;

  const matches = useMemo(() => {
    const words = norm(query ?? "").split(/[^a-z0-9ñ]+/).filter(Boolean);
    if (!words.length) return options;
    // Every typed word must start one of the option's words ("pru b" → "Cliente Prueba B").
    return options.filter((o) => {
      const tokens = norm(`${o.label} ${o.hint ?? ""}`).split(/[^a-z0-9ñ]+/).filter(Boolean);
      return words.every((w) => tokens.some((t) => t.startsWith(w)));
    });
  }, [options, query]);

  function choose(o: SearchOption) {
    onChange(o.id);
    setQuery(null);
    setOpen(false);
  }

  function close() {
    setOpen(false);
    setQuery(null);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      setActive((i) => Math.min(i + 1, matches.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      if (open && matches[active]) {
        e.preventDefault();
        choose(matches[active]);
      }
    } else if (e.key === "Escape") {
      close();
    }
  }

  const shown = open ? matches : [];
  return (
    <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close(); }}>
      <div className="flex">
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          disabled={disabled}
          placeholder={selected ? undefined : placeholder}
          value={query ?? selected?.label ?? ""}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
          onFocus={(e) => { e.target.select(); setOpen(true); setActive(0); }}
          onKeyDown={onKeyDown}
          className="w-full border border-line-strong bg-surface-2 px-3 py-2 text-[0.95rem] text-ink placeholder:text-ink-faint transition-colors focus:outline-2 focus:outline-brass focus:border-brass"
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Ver todas las opciones"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { if (open) close(); else { setQuery(""); setOpen(true); setActive(0); inputRef.current?.focus(); } }}
          className="border border-l-0 border-line-strong bg-surface-2 px-2.5 text-ink-faint hover:text-ink"
        >
          ▾
        </button>
      </div>
      {open && (
        <ul id={listId} role="listbox" className="absolute z-20 left-0 right-0 mt-1 max-h-72 overflow-auto border border-line-strong bg-surface shadow-lg">
          {shown.length === 0 && <li className="px-3 py-2 text-sm text-ink-faint">{emptyText}</li>}
          {shown.map((o, i) => (
            <li
              key={o.id}
              role="option"
              aria-selected={o.id === value}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(o)}
              className={`px-3 py-2 text-sm cursor-pointer ${i === active ? "bg-surface-2" : ""} ${o.id === value ? "font-medium" : ""}`}
            >
              {o.label}
              {o.hint && <span className="block text-xs text-ink-faint">{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
