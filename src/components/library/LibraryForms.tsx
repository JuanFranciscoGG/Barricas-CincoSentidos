import { ActionForm, SubmitButton } from "@/components/ui/ActionForm";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { addSource, deleteSource, saveChapter } from "@/lib/actions/barrel-library";
import {
  CHAPTER_LABELS,
  IDENTIFICATION_STATUS_LABELS,
  LIBRARY_STATUS_LABELS,
  SOURCE_KIND_LABELS,
  type ChapterKey,
  type IdentificationStatus,
  type LibraryStatus,
} from "@/lib/barrel-library/status";
import { LIBRARY_PATH } from "@/lib/barrel-library/paths";

export function LibraryNav({ current }: { current: "inicio" | "tonelerias" | "modelos" | "equivalencias" | "barricas" }) {
  const items = [
    { key: "inicio", href: LIBRARY_PATH, label: "Resumen" },
    { key: "tonelerias", href: `${LIBRARY_PATH}#tonelerias`, label: "Tonelerías" },
    { key: "modelos", href: `${LIBRARY_PATH}#modelos`, label: "Modelos" },
    { key: "equivalencias", href: `${LIBRARY_PATH}/equivalencias`, label: "Equivalencias" },
    { key: "barricas", href: `${LIBRARY_PATH}/barricas`, label: "Barricas físicas" },
  ];
  return (
    <div className="flex flex-col gap-3">
      <Link href="/dashboard/knowledge" className="text-sm text-ink-faint hover:text-brass-strong">
        ← Conocimiento
      </Link>
      <nav className="flex gap-1 flex-wrap">
        {items.map((i) => (
          <Link
            key={i.key}
            href={i.href}
            className={`px-3 py-1.5 text-[0.7rem] uppercase tracking-[0.14em] font-[family-name:var(--font-archivo)] border ${
              current === i.key ? "border-ink text-ink" : "border-line text-ink-faint hover:text-ink"
            }`}
          >
            {i.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const tone = status === "published" ? "low" : status === "draft" ? "med" : "neutral";
  return <Badge tone={tone}>{LIBRARY_STATUS_LABELS[status as LibraryStatus] ?? status}</Badge>;
}

export function IdentificationBadge({ status }: { status: string }) {
  const tone = status === "verified" ? "low" : status === "partial" ? "brass" : status === "pending" ? "med" : "high";
  return <Badge tone={tone}>{IDENTIFICATION_STATUS_LABELS[status as IdentificationStatus] ?? status}</Badge>;
}

export function LibraryStatusSelect({ name = "status", value, id }: { name?: string; value: string; id?: string }) {
  return (
    <Select name={name} id={id ?? name} defaultValue={value}>
      {Object.entries(LIBRARY_STATUS_LABELS).map(([k, l]) => (
        <option key={k} value={k}>
          {l}
        </option>
      ))}
    </Select>
  );
}

export function SavedNotice({ show }: { show: boolean }) {
  if (!show) return null;
  return <p className="text-sm text-sev-low border border-line bg-sev-low-bg px-3 py-2">Cambios guardados.</p>;
}

export type Target = { kind: "cooperage" | "model" | "variant"; id: string };

interface SourceRow {
  id: string;
  title: string;
  url: string;
  publisher: string | null;
  kind: string;
  supports: string | null;
  accessedAt: Date | null;
}

const fmt = (d: Date | null) => (d ? d.toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" }) : "—");

export function SourcesEditor({ target, sources }: { target: Target; sources: SourceRow[] }) {
  return (
    <Card>
      <CardTitle>Fuentes documentales</CardTitle>
      <p className="text-xs text-ink-faint mb-3">Ficha técnica o página oficial específica antes que la portada. Las fuentes publicadas se muestran al cliente como enlaces.</p>
      <ul className="divide-y divide-line">
        {sources.map((s) => (
          <li key={s.id} className="py-3 flex gap-3 items-start justify-between">
            <div className="min-w-0">
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4 break-words">
                {s.title}
              </a>
              <div className="text-xs text-ink-faint mt-0.5 break-all">{s.url}</div>
              <div className="text-xs text-ink-soft mt-1">
                {SOURCE_KIND_LABELS[s.kind as keyof typeof SOURCE_KIND_LABELS] ?? s.kind}
                {s.publisher ? ` · ${s.publisher}` : ""} · consultada {fmt(s.accessedAt)}
              </div>
              {s.supports && <div className="text-sm text-ink-soft mt-1">Respalda: {s.supports}</div>}
            </div>
            <form action={deleteSource.bind(null, s.id)}>
              <Button type="submit" variant="ghost" size="sm" aria-label={`Quitar fuente ${s.title}`}>
                Quitar
              </Button>
            </form>
          </li>
        ))}
        {sources.length === 0 && <li className="py-3 text-sm text-sev-med">Sin fuentes: no debería publicarse.</li>}
      </ul>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm text-brass-strong">Agregar fuente</summary>
        <ActionForm action={addSource.bind(null, target)} className="grid sm:grid-cols-2 gap-3 mt-3">
          <Field label="Título" htmlFor={`src-title-${target.id}`}>
            <Input id={`src-title-${target.id}`} name="title" required />
          </Field>
          <Field label="Enlace (https)" htmlFor={`src-url-${target.id}`}>
            <Input id={`src-url-${target.id}`} name="url" type="url" required placeholder="https://" />
          </Field>
          <Field label="Editor / fabricante" htmlFor={`src-pub-${target.id}`}>
            <Input id={`src-pub-${target.id}`} name="publisher" />
          </Field>
          <Field label="Tipo" htmlFor={`src-kind-${target.id}`}>
            <Select id={`src-kind-${target.id}`} name="kind" defaultValue="official">
              {Object.entries(SOURCE_KIND_LABELS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Idioma" htmlFor={`src-lang-${target.id}`}>
            <Input id={`src-lang-${target.id}`} name="language" placeholder="fr, en, it, es" />
          </Field>
          <Field label="Qué datos respalda" htmlFor={`src-sup-${target.id}`}>
            <Input id={`src-sup-${target.id}`} name="supports" />
          </Field>
          <div className="sm:col-span-2">
            <SubmitButton size="sm">
              Agregar fuente
            </SubmitButton>
          </div>
        </ActionForm>
      </details>
    </Card>
  );
}

interface ChapterRow {
  chapter: string;
  body: string;
  status: string;
}

const HINTS: Record<ChapterKey, string> = {
  intro: "Opcional.",
  origin: "Tonelería: historia, ubicación, tradición. Solo se toma de la tonelería.",
  wood: "Madera verificada: especie, origen, selección, secado.",
  craft: "Fabricación y tostado.",
  special: "Por qué existe el modelo y qué lo distingue. Nunca se toma de la tonelería.",
  wine: "Recomendaciones del fabricante sobre vinos o crianza. El resto del capítulo 5 se arma solo con la producción activa.",
};

export function ChaptersEditor({ target, chapters, keys }: { target: Target; chapters: ChapterRow[]; keys: ChapterKey[] }) {
  return (
    <Card>
      <CardTitle>Relato para el cliente</CardTitle>
      <p className="text-xs text-ink-faint mb-3">
        Se muestra el texto más específico publicado (variante › modelo › familia › tonelería). Dejar vacío y guardar borra el capítulo. Separá párrafos con una línea en blanco.
      </p>
      <div className="flex flex-col gap-5">
        {keys.map((key) => {
          const row = chapters.find((c) => c.chapter === key);
          return (
            <ActionForm key={key} id={`cap-${key}`} action={saveChapter.bind(null, target, key)} className="flex flex-col gap-2 border-t border-line pt-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="font-medium">{CHAPTER_LABELS[key]}</span>
                {row ? <StatusBadge status={row.status} /> : <Badge>Sin texto</Badge>}
              </div>
              <Textarea name="body" rows={5} defaultValue={row?.body ?? ""} aria-label={CHAPTER_LABELS[key]} />
              <span className="text-xs text-ink-faint">{HINTS[key]}</span>
              <div className="flex gap-2 items-center">
                <div className="w-44">
                  <LibraryStatusSelect id={`cap-status-${target.id}-${key}`} value={row?.status ?? "draft"} />
                </div>
                <SubmitButton size="sm" variant="secondary">
                  Guardar capítulo
                </SubmitButton>
              </div>
            </ActionForm>
          );
        })}
      </div>
    </Card>
  );
}

/** A labelled textarea/input pair for the long technical fields. */
export function TextField({
  name,
  label,
  value,
  long,
  hint,
  idPrefix = "",
}: {
  name: string;
  label: string;
  value: string | number | null | undefined;
  long?: boolean;
  hint?: string;
  idPrefix?: string;
}) {
  const id = `${idPrefix}${name}`;
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      {long ? <Textarea id={id} name={name} rows={3} defaultValue={value ?? ""} /> : <Input id={id} name={name} defaultValue={value ?? ""} />}
    </Field>
  );
}
