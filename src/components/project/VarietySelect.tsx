import Link from "next/link";
import { Select } from "@/components/ui/Field";

const NEW_VARIETY_HREF = "/dashboard/knowledge/variety/new";

/**
 * The «Variedad» picker of a wine: only the grape varieties saved in
 * Conocimiento (see src/lib/varieties.ts). When the one needed is missing,
 * the link opens the new-entry form in another tab so this form keeps what
 * was already typed.
 */
export function VarietySelect({
  id,
  varieties,
  defaultValue = "",
  legacyVariety,
}: {
  id: string;
  varieties: { key: string; title: string; status: string }[];
  defaultValue?: string;
  /** Free-text variety of an older wine that has none picked yet: keeping it is allowed. */
  legacyVariety?: string | null;
}) {
  return (
    <>
      <Select id={id} name="varietyKnowledgeKey" defaultValue={defaultValue} required={!legacyVariety}>
        <option value="" disabled={!legacyVariety}>
          {legacyVariety ? `Mantener «${legacyVariety}» (sin ficha)` : "Elegí una variedad"}
        </option>
        {varieties.map((v) => (
          <option key={v.key} value={v.key}>
            {v.status === "published" ? v.title : `${v.title} (borrador)`}
          </option>
        ))}
      </Select>
      <span className="text-xs text-ink-faint font-[family-name:var(--font-archivo)]">
        Las variedades de uva de Conocimiento. ¿No está?{" "}
        <Link href={NEW_VARIETY_HREF} target="_blank" className="underline underline-offset-2 hover:text-brass-strong">
          Agregala en Conocimiento
        </Link>{" "}
        y volvé a abrir este formulario.
      </span>
    </>
  );
}
