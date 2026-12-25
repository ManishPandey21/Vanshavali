import type { ReactNode } from "react";

/*
 * Shared pieces of the public heritage pages (the landing page and the Jyotish guide): the
 * small eyebrow label and the heading with one phrase in the accent colour.
 */

/** Small label above a heading, in the page's own case: capitals and letter-spacing break Devanagari and shout in English. */
export function Eyebrow({ children, tone = "rust", center = false }: { children: ReactNode; tone?: "rust" | "gold"; center?: boolean }) {
  return <p className={`text-base font-semibold ${center ? "text-center" : ""} ${tone === "gold" ? "text-gold" : "text-rust"}`}>{children}</p>;
}

/** Heading with one phrase in the accent colour. */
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
    <Tag id={id} className={`font-display leading-[1.2] font-bold text-balance ${className}`}>
      {before}{" "}
      <em className={`not-italic ${tone === "gold" ? "text-gold" : "text-rust"}`}>{accent}</em>
      {after ? <> {after}</> : null}
    </Tag>
  );
}
