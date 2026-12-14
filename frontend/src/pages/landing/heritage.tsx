import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@fontsource/playfair-display/400.css";
import "@fontsource/playfair-display/400-italic.css";
import "@fontsource/playfair-display/600.css";
import "@fontsource/playfair-display/700.css";
import "@fontsource/playfair-display/700-italic.css";
import "@fontsource/eb-garamond/400.css";
import "@fontsource/eb-garamond/400-italic.css";
import "@fontsource/eb-garamond/500.css";
// Regular weight for Devanagari serif text (the app bundles only 600/700, which made Hindi body
// copy and the Sanskrit verses render semibold). unicode-range limits it to Devanagari glyphs:
// one ~51 KB woff2, fetched on the English page too because it shows Sanskrit verses.
import "@fontsource/noto-serif-devanagari/400.css";

/*
 * Shared pieces of the public heritage pages (the landing page and the Jyotish guide): the
 * Playfair Display / EB Garamond fonts, the small eyebrow label and the italic-accent heading.
 */

/** Small label above a heading. Letter-spacing breaks Devanagari conjuncts and matras, so it is Latin-only. */
export function Eyebrow({ children, tone = "rust", center = false }: { children: ReactNode; tone?: "rust" | "gold"; center?: boolean }) {
  const { i18n } = useTranslation();
  const latin = !i18n.language.startsWith("hi");
  const color = tone === "gold" ? "text-gold" : "text-rust";
  return (
    <p className={`flex items-center gap-3 ${center ? "justify-center" : ""} ${color} ${latin ? "text-[11px] font-semibold tracking-[0.28em] uppercase" : "text-sm font-semibold"}`}>
      <span className="h-px w-8 bg-current opacity-50" aria-hidden />
      {children}
      <span className="h-px w-8 bg-current opacity-50" aria-hidden />
    </p>
  );
}

/** Heading with one italic accent phrase, the signature of this design. */
export function AccentHeading({
  id,
  before,
  accent,
  after,
  tone = "rust",
  className = "",
  as: Tag = "h2",
}: {
  id?: string;
  before: string;
  accent: string;
  after?: string;
  tone?: "rust" | "gold";
  className?: string;
  as?: "h1" | "h2" | "h3";
}) {
  return (
    <Tag id={id} className={`font-heritage leading-[1.08] font-bold text-balance ${className}`}>
      {before}{" "}
      <em className={`font-normal italic ${tone === "gold" ? "text-gold" : "text-rust"}`}>{accent}</em>
      {after ? <> {after}</> : null}
    </Tag>
  );
}
