"use client";

import { useState } from "react";
import Image from "next/image";

/** One previous wine of the barrel, already formatted on the server (only real data). */
export interface PreviousWineView {
  id: string;
  label: string;
  line: string | null;
  bottled: string | null;
  facts: { label: string; value: string }[];
  closingNote: string | null;
  story: string | null;
  photos: { src: string; caption: string | null }[];
}

/**
 * "Mis vinos de la barrica" — the wines this barrel has already made, newest
 * first, as a personal collection. Rendered only when at least one previous
 * wine exists. Same expandable-row pattern as "Tu vino y su origen": a short
 * summary per wine, its essentials on tap. Read-only.
 */
export function PreviousWinesSection({ wines }: { wines: PreviousWineView[] }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // Own minimal viewer (same look as the page lightbox) with unoptimized images:
  // these photos are private and must load with the visitor's own session.
  const [viewing, setViewing] = useState<{ src: string; title: string; caption: string | null } | null>(null);

  return (
    <section id="vinos" className="cs-wrap" style={{ paddingTop: "clamp(64px,10vw,120px)", paddingBottom: "clamp(40px,6vw,80px)" }}>
      <div className="cs-eyebrow pb-3" style={{ fontSize: 11, color: "var(--cs-ink)", borderBottom: "2px solid var(--cs-ink)" }}>MIS VINOS DE LA BARRICA</div>
      <p className="mt-5 italic max-w-[34em]" style={{ fontSize: 17, lineHeight: 1.5, color: "var(--cs-ink-soft)" }}>
        Descubrí los vinos que han formado parte de la historia de tu barrica.
      </p>

      <div style={{ marginTop: 40, borderTop: "2px solid var(--cs-ink)" }}>
        {wines.map((w) => {
          const isOpen = !!open[w.id];
          const panelId = `vino-${w.id}`;
          return (
            <div key={w.id} style={{ borderBottom: "1px solid var(--cs-line-strong)" }}>
              <button
                onClick={() => setOpen((o) => ({ ...o, [w.id]: !o[w.id] }))}
                aria-expanded={isOpen}
                aria-controls={panelId}
                className="w-full text-left flex items-start"
                style={{ padding: "22px 0", gap: 16 }}
              >
                <span className="flex-1 min-w-0">
                  <span className="block" style={{ fontSize: "clamp(28px,5vw,36px)", lineHeight: 1.08, letterSpacing: "-0.01em" }}>{w.label}</span>
                  {w.line && (
                    <span className="block cs-sans" style={{ marginTop: 8, fontSize: 13, letterSpacing: "0.02em", color: "var(--cs-ink-soft)" }}>{w.line}</span>
                  )}
                  {w.bottled && (
                    <span className="block cs-sans" style={{ marginTop: 4, fontSize: 12, letterSpacing: "0.04em", color: "var(--cs-ink-faint)" }}>{w.bottled}</span>
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className="flex-none cs-sans"
                  style={{ marginTop: 10, fontSize: 20, color: "var(--cs-wine)", transform: isOpen ? "rotate(45deg)" : "none", transition: "transform .45s ease" }}
                >
                  +
                </span>
              </button>

              <div id={panelId} className="grid" style={{ gridTemplateRows: isOpen ? "1fr" : "0fr", transition: "grid-template-rows .6s cubic-bezier(.22,.8,.3,1)" }}>
                <div className="overflow-hidden" inert={!isOpen}>
                  <div style={{ paddingBottom: 28 }}>
                    {w.facts.length > 0 && (
                      <dl
                        className="grid"
                        style={{ gridTemplateColumns: "repeat(auto-fill,minmax(min(100%,150px),1fr))", borderTop: "1px solid var(--cs-line)", borderLeft: "1px solid var(--cs-line)" }}
                      >
                        {w.facts.map((f) => (
                          <div key={f.label} style={{ padding: "12px 14px 14px", borderRight: "1px solid var(--cs-line)", borderBottom: "1px solid var(--cs-line)" }}>
                            <dt className="cs-sans" style={{ fontSize: 10, letterSpacing: "0.18em", color: "var(--cs-ink-faint)" }}>{f.label}</dt>
                            <dd style={{ margin: "8px 0 0", fontSize: 18, lineHeight: 1.25 }}>{f.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}

                    {w.closingNote && (
                      <p style={{ margin: "24px 0 0", fontSize: 18, lineHeight: 1.55, maxWidth: "34em", color: "#3e3834", whiteSpace: "pre-line", textWrap: "pretty" }}>
                        {w.closingNote}
                      </p>
                    )}

                    {w.story && (
                      <p className="italic" style={{ margin: "24px 0 0", fontSize: 20, lineHeight: 1.45, maxWidth: "30em", whiteSpace: "pre-line", textWrap: "pretty" }}>
                        &ldquo;{w.story.trim()}&rdquo;
                      </p>
                    )}

                    {w.photos.length > 0 && (
                      <div className="grid" style={{ marginTop: 24, gap: 8, gridTemplateColumns: "repeat(3,minmax(0,1fr))", maxWidth: 520 }}>
                        {w.photos.map((p) => (
                          <button
                            key={p.src}
                            onClick={() => setViewing({ src: p.src, title: w.label, caption: p.caption })}
                            className="relative block overflow-hidden"
                            style={{ aspectRatio: "1 / 1", background: "var(--cs-paper-2)" }}
                            aria-label={p.caption ? `Ver foto: ${p.caption}` : "Ver foto"}
                          >
                            <Image src={p.src} alt={p.caption ?? ""} fill sizes="(max-width: 600px) 33vw, 170px" className="object-cover" unoptimized />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {viewing && (
        <div onClick={() => setViewing(null)} className="cs-lightbox cs-fade-in flex flex-col justify-center" role="dialog" aria-modal="true" aria-label={viewing.title}>
          <div className="relative w-full" style={{ maxHeight: "78vh", height: "78vh" }}>
            <Image src={viewing.src} alt={viewing.caption ?? ""} fill sizes="100vw" className="object-contain" unoptimized />
          </div>
          <div className="px-6 py-5 max-w-[440px] mx-auto w-full">
            <div className="cs-eyebrow cs-eyebrow--dark">{viewing.title.toUpperCase()}</div>
            {viewing.caption && (
              <div className="mt-1.5 text-[19px]" style={{ color: "rgba(239,234,224,.85)" }}>
                {viewing.caption}
              </div>
            )}
            <div className="cs-eyebrow cs-eyebrow--dark mt-4">TOCÁ PARA CERRAR</div>
          </div>
        </div>
      )}
    </section>
  );
}
