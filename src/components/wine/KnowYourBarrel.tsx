"use client";

import { useState } from "react";
import Image from "next/image";
import type { BarrelStory } from "@/lib/barrel-library/story";

/**
 * "Conocé tu barrica": the researched story of the customer's physical barrel
 * (its cooperage, model and, when verified, its variant), told in expandable
 * chapters. Everything shown was resolved server-side from published library
 * content; nothing here knows about owners, prices or internal notes.
 */
export function KnowYourBarrel({ story, barrelNumber }: { story: BarrelStory; barrelNumber: string }) {
  const [open, setOpen] = useState<Record<string, boolean>>({ [story.chapters[0]?.key ?? ""]: true });
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));

  const title = story.modelName ?? story.cooperageName;
  // e.g. "Fruité · Tonnellerie Nadalié"; a family is named only when the model name does not already carry it.
  const showFamily = story.familyName && story.modelName && !story.modelName.includes(story.familyName);
  const subtitle = [story.variantName, showFamily ? story.familyName : null, story.modelName ? story.cooperageName : null]
    .filter(Boolean)
    .join(" · ");
  const facts = [
    { label: "TONELERÍA", value: story.cooperageName },
    story.cooperageLocation ? { label: "ORIGEN", value: story.cooperageLocation } : null,
    story.manufactureYear ? { label: "FABRICADA EN", value: String(story.manufactureYear) } : null,
  ].filter((f): f is { label: string; value: string } => Boolean(f));

  const extra = [
    story.technical.length > 0 && { key: "ficha", title: "Ficha técnica" },
    story.sources.length > 0 && { key: "fuentes", title: "Fuentes oficiales" },
  ].filter((x): x is { key: string; title: string } => Boolean(x));

  return (
    <section id="tu-barrica" className="cs-wrap" style={{ paddingTop: "clamp(64px,10vw,120px)", paddingBottom: "clamp(40px,6vw,80px)" }}>
      <div className="cs-eyebrow pb-3" style={{ fontSize: 11, color: "var(--cs-ink)", borderBottom: "2px solid var(--cs-ink)" }}>
        CONOCÉ TU BARRICA · {barrelNumber}
      </div>

      <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]" style={{ gap: "clamp(24px,4vw,56px)", marginTop: 28 }}>
        <div className="min-w-0">
          <p className="cs-sans m-0" style={{ fontSize: 11, letterSpacing: "0.22em", color: "var(--cs-wine)" }}>EL CARÁCTER DETRÁS DE TU VINO</p>
          <h2 className="m-0 font-normal" style={{ marginTop: 14, fontSize: "clamp(40px,8vw,68px)", lineHeight: 0.98, letterSpacing: "-0.025em", textWrap: "balance" }}>
            {title}
          </h2>
          {subtitle && (
            <p className="cs-sans m-0" style={{ marginTop: 12, fontSize: 13, letterSpacing: "0.06em", color: "var(--cs-ink-soft)" }}>{subtitle}</p>
          )}
          <p className="m-0 italic" style={{ marginTop: 20, fontSize: 18, lineHeight: 1.55, color: "#3e3834", maxWidth: "34em", textWrap: "pretty" }}>
            Tu barrica no es solo un recipiente de madera: es una herramienta pensada por una tonelería para darle al vino un carácter determinado. Esta es su historia.
          </p>
          <div className="grid" style={{ marginTop: 26, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,150px),1fr))", borderTop: "2px solid var(--cs-ink)" }}>
            {facts.map((f) => (
              <div key={f.label} style={{ padding: "12px 12px 12px 0", borderBottom: "1px solid var(--cs-line-strong)" }}>
                <div className="cs-sans" style={{ fontSize: 10, letterSpacing: "0.16em", color: "var(--cs-ink-faint)" }}>{f.label}</div>
                <div style={{ marginTop: 5, fontSize: 17, lineHeight: 1.3 }}>{f.value}</div>
              </div>
            ))}
          </div>
        </div>

        <figure className="m-0 min-w-0">
          <div className="relative overflow-hidden" style={{ aspectRatio: "4 / 5", background: "var(--cs-cellar)" }}>
            <Image src="/brand/barrel-portrait.jpg" alt="Barricas en la cava de Bodega Cinco Sentidos" fill sizes="(min-width: 768px) 40vw, 100vw" className="object-cover" />
          </div>
          <figcaption className="cs-sans" style={{ marginTop: 8, fontSize: 11, lineHeight: 1.4, color: "var(--cs-ink-faint)" }}>
            Cava de Bodega Cinco Sentidos. Imagen ilustrativa: no corresponde al modelo exacto.
          </figcaption>
        </figure>
      </div>

      <div style={{ marginTop: 48, borderTop: "2px solid var(--cs-ink)" }}>
        {story.chapters.map((c) => (
          <Accordion
            key={c.key}
            id={`tu-barrica-${c.key}`}
            eyebrow={c.perProduction ? "TU VINO ACTUAL" : undefined}
            title={c.title}
            open={Boolean(open[c.key])}
            onToggle={() => toggle(c.key)}
          >
            {c.paragraphs.map((p, i) => (
              <p key={i} style={{ margin: i === 0 ? 0 : "14px 0 0", fontSize: 17, lineHeight: 1.65, color: "#3e3834", textWrap: "pretty" }}>{p}</p>
            ))}
          </Accordion>
        ))}

        {extra.map((x) => (
          <Accordion key={x.key} id={`tu-barrica-${x.key}`} title={x.title} small open={Boolean(open[x.key])} onToggle={() => toggle(x.key)}>
            {x.key === "ficha" ? (
              <dl className="grid m-0" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,240px),1fr))", borderTop: "1px solid var(--cs-line-strong)" }}>
                {story.technical.map((t, i) => (
                  <div key={`${t.label}-${i}`} style={{ padding: "12px 14px 12px 0", borderBottom: "1px solid var(--cs-line)" }}>
                    <dt className="cs-sans" style={{ fontSize: 10, letterSpacing: "0.14em", color: "var(--cs-ink-faint)" }}>{t.label.toUpperCase()}</dt>
                    <dd className="m-0" style={{ marginTop: 5, fontSize: 15, lineHeight: 1.45 }}>{t.value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <>
                <ul className="m-0 p-0 list-none">
                  {story.sources.map((s) => (
                    <li key={s.url} style={{ padding: "10px 0", borderBottom: "1px solid var(--cs-line)" }}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 16, lineHeight: 1.4, textDecoration: "underline", textUnderlineOffset: 3 }}>
                        {s.title}
                        <span className="sr-only"> (se abre en una pestaña nueva)</span>
                      </a>
                      <span className="block cs-sans" style={{ marginTop: 3, fontSize: 11, color: "var(--cs-ink-faint)" }}>
                        {s.publisher ?? new URL(s.url).hostname}
                        {s.secondary ? " · fuente secundaria" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="cs-sans" style={{ margin: "14px 0 0", fontSize: 12, lineHeight: 1.5, color: "var(--cs-ink-faint)" }}>
                  Información publicada por los fabricantes y revisada por Bodega Cinco Sentidos. Los aportes descriptos son potenciales: el resultado final depende del vino y de su crianza.
                </p>
              </>
            )}
          </Accordion>
        ))}
      </div>
    </section>
  );
}

function Accordion({
  id,
  eyebrow,
  title,
  open,
  small,
  onToggle,
  children,
}: {
  id: string;
  eyebrow?: string;
  title: string;
  open: boolean;
  small?: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div style={{ borderBottom: "1px solid var(--cs-line-strong)" }}>
      <button onClick={onToggle} aria-expanded={open} aria-controls={id} className="w-full text-left flex items-start" style={{ padding: "20px 0", gap: 16 }}>
        <span className="flex-1 min-w-0">
          {eyebrow && <span className="block cs-sans" style={{ fontSize: 10, letterSpacing: "0.2em", color: "var(--cs-wine)", marginBottom: 6 }}>{eyebrow}</span>}
          <span className={small ? "block cs-sans" : "block"} style={small ? { fontSize: 12, letterSpacing: "0.16em", textTransform: "uppercase" } : { fontSize: "clamp(22px,4vw,28px)", lineHeight: 1.15 }}>
            {title}
          </span>
        </span>
        <span aria-hidden="true" className="flex-none cs-sans" style={{ marginTop: small ? 0 : 4, fontSize: 20, color: "var(--cs-wine)", transform: open ? "rotate(45deg)" : "none", transition: "transform .45s ease" }}>
          +
        </span>
      </button>
      <div id={id} className="grid" style={{ gridTemplateRows: open ? "1fr" : "0fr", transition: "grid-template-rows .6s cubic-bezier(.22,.8,.3,1)" }}>
        <div className="overflow-hidden" inert={!open}>
          <div style={{ paddingBottom: 26, maxWidth: "40em" }}>{children}</div>
        </div>
      </div>
    </div>
  );
}
