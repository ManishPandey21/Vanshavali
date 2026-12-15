import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, ArrowUpRight, CalendarDays, Clock, MapPin, ShieldCheck, Sparkles, Sun, type LucideIcon } from "lucide-react";
import { rashis } from "../../lib/astrology/rashis";

/**
 * Hero of the public Jyotish guide: a night sky with a gold rashi wheel. Everything drawn here is
 * decorative SVG (aria-hidden) — no image download, nothing that reads family data. The
 * "Calculate" card shows what Hora asks for and opens Hora itself: Hora does not take birth details
 * from its URL, and Vanshavali sends it nothing, so the card has no inputs to collect.
 */

const CARD_FIELDS: { key: "date" | "time" | "place"; icon: LucideIcon }[] = [
  { key: "date", icon: CalendarDays },
  { key: "time", icon: Clock },
  { key: "place", icon: MapPin },
];

const TRUST: { key: "private" | "ephemeris" | "parashara"; icon: LucideIcon }[] = [
  { key: "private", icon: ShieldCheck },
  { key: "ephemeris", icon: Sparkles },
  { key: "parashara", icon: Sun },
];

export function JyotishHero({ hora, startTo, startLabel, btnText }: { hora: string | null; startTo: string; startLabel: string; btnText: string }) {
  const { t, i18n } = useTranslation();
  const hindi = i18n.language.startsWith("hi");
  const k = (key: string) => t(`jyotish.hero.${key}`);
  // With a configured Hora address the button opens Hora; until then it leads to the Hora section, which says "coming soon".
  const calculate = hora ? { href: hora, target: "_blank", rel: "noopener noreferrer" } : { href: "#hora" };

  return (
    <section
      aria-labelledby="jyotish-title"
      className="relative isolate overflow-hidden bg-night-950 bg-[radial-gradient(ellipse_at_70%_35%,#1b2463_0%,#0b1236_45%,#060a22_100%)] px-4 pt-16 pb-20 text-cream sm:pt-20 lg:pb-28"
    >
      <SkyBackdrop />
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <div>
          <p className="inline-flex rounded-full border border-star/50 bg-night-900/60 px-4 py-1.5 font-sans text-sm text-star backdrop-blur motion-safe:animate-rise">
            {k("kicker")}
          </p>
          <h1
            id="jyotish-title"
            className={`mt-6 font-heritage text-5xl font-bold text-balance [text-shadow:0_0_28px_rgba(242,198,90,0.18)] motion-safe:animate-rise motion-safe:[animation-delay:120ms] sm:text-6xl lg:text-[4.2rem] ${hindi ? "leading-[1.3]" : "leading-[1.04]"}`}
          >
            {k("titleA")} <em className="font-normal text-star italic">{k("titleEm")}</em>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-cream/80 motion-safe:animate-rise motion-safe:[animation-delay:240ms]">{k("lead")}</p>

          {/* What Hora asks for, and the way to it */}
          <div className="mt-9 rounded-2xl border border-star/25 bg-night-900/70 p-5 shadow-2xl shadow-black/40 backdrop-blur motion-safe:animate-rise motion-safe:[animation-delay:360ms] sm:p-6">
            <h2 className="font-sans text-base font-semibold text-star">{k("card.title")}</h2>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              <ul className="contents">
                {CARD_FIELDS.map(({ key, icon: I }) => (
                  <li key={key} className="flex items-center gap-2.5 rounded-lg border border-cream/10 bg-night-950/60 px-3 py-3 font-sans text-sm whitespace-nowrap text-cream/80">
                    <I className="size-4 shrink-0 text-star" aria-hidden />
                    {k(`card.${key}`)}
                  </li>
                ))}
              </ul>
              <a
                {...calculate}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-[#f7d57a] to-[#e3a93a] px-5 py-3 font-sans text-sm font-bold text-night-950 sm:col-span-3 shadow-lg shadow-star/20 hover:from-[#fbe09a] hover:to-[#eab54d]"
              >
                {k("card.calculate")}
                {hora ? <ArrowUpRight className="size-4" aria-hidden /> : <ArrowRight className="size-4" aria-hidden />}
                {hora && <span className="sr-only">({t("jyotish.hora.newTab")})</span>}
              </a>
            </div>
            <p className="mt-3 font-sans text-xs text-cream/55">{k("card.note")}</p>
          </div>

          <div className="mt-7 flex flex-col gap-3 font-sans sm:flex-row sm:flex-wrap">
            <Link
              to={startTo}
              className={`inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-b from-[#f7d57a] to-[#e3a93a] px-7 py-3.5 whitespace-nowrap ${btnText} text-night-950 hover:from-[#fbe09a] hover:to-[#eab54d]`}
            >
              {startLabel}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <a
              href="#nakshatras"
              className={`inline-flex items-center justify-center rounded-lg border border-cream/40 px-7 py-3.5 whitespace-nowrap ${btnText} text-cream hover:bg-cream/10`}
            >
              {k("explore")}
            </a>
          </div>

          <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 font-sans text-sm text-cream/75">
            {TRUST.map(({ key, icon: I }) => (
              <li key={key} className="flex items-center gap-2">
                <I className="size-4 text-star" aria-hidden />
                {k(`trust.${key}`)}
              </li>
            ))}
          </ul>
        </div>

        <figure className="relative m-0 mx-auto w-full max-w-md lg:max-w-none">
          <RashiWheel />
          <blockquote className="mx-auto mt-4 max-w-sm text-center">
            <p className="font-heritage text-2xl text-star" lang="sa">
              {k("verse")}
            </p>
            <p className="mt-1 font-garamond text-lg text-cream/75 italic">“{k("verseMeaning")}”</p>
            <footer className="mt-1 font-sans text-xs text-cream/55">— {k("verseSource")}</footer>
          </blockquote>
        </figure>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ decorative sky */

const STARS: readonly (readonly [number, number, number])[] = [
  [4, 12, 1.2], [9, 46, 0.8], [14, 22, 1], [19, 70, 0.7], [23, 8, 0.9], [28, 38, 0.6], [33, 88, 1], [38, 16, 0.7],
  [44, 60, 0.9], [49, 30, 0.6], [53, 6, 1.1], [57, 78, 0.7], [62, 44, 0.8], [66, 18, 0.6], [71, 92, 0.9], [76, 58, 0.7],
  [81, 30, 1], [86, 74, 0.6], [90, 10, 0.9], [95, 48, 0.8], [97, 86, 0.7], [2, 92, 0.9], [41, 96, 0.6], [68, 66, 0.5],
];

/** Constellation-like polylines, in percent of the section. */
const CONSTELLATIONS: readonly (readonly [number, number])[][] = [
  [[57, 18], [61, 14], [65, 16], [68, 11], [72, 13]],
  [[84, 36], [88, 32], [92, 35], [95, 30]],
  [[46, 70], [49, 64], [52, 67], [55, 60]],
];

const PETALS: readonly { x: number; y: number; s: number; r: number; d: number }[] = [
  { x: 52, y: 64, s: 1, r: -20, d: 0 },
  { x: 92, y: 58, s: 1.2, r: 30, d: -4 },
  { x: 88, y: 18, s: 0.8, r: 60, d: -8 },
  { x: 60, y: 84, s: 0.9, r: 10, d: -2 },
  { x: 97, y: 76, s: 0.7, r: -40, d: -6 },
];

function SkyBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
      {/* aurora clouds along the bottom */}
      <div className="absolute inset-x-0 bottom-0 h-2/5 bg-[radial-gradient(ellipse_at_85%_100%,rgba(120,70,200,0.35),transparent_60%),radial-gradient(ellipse_at_60%_110%,rgba(40,160,170,0.22),transparent_55%)]" />
      <svg className="absolute inset-0 size-full" preserveAspectRatio="none" viewBox="0 0 100 100">
        {STARS.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r * 0.12} fill="#f2c65a" opacity={0.35 + (i % 4) * 0.15} />
        ))}
        {CONSTELLATIONS.map((pts, i) => (
          <g key={i} className="hidden lg:block">
            <polyline points={pts.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="#f2c65a" strokeOpacity={0.35} strokeWidth={0.08} />
            {pts.map(([x, y], j) => (
              <circle key={j} cx={x} cy={y} r={0.18} fill="#f7d57a" />
            ))}
          </g>
        ))}
      </svg>
      {/* the Moon */}
      <div className="absolute top-8 right-[6%] hidden size-28 rounded-full bg-[radial-gradient(circle_at_35%_35%,#f4f1ea_0%,#cfcab9_55%,#8f8a7c_100%)] opacity-90 shadow-[0_0_60px_18px_rgba(190,200,255,0.25)] lg:block xl:size-36" />
      {/* drifting petals */}
      {PETALS.map((p, i) => (
        <svg
          key={i}
          viewBox="0 0 20 30"
          className="absolute hidden w-5 text-star/70 motion-safe:animate-drift sm:block"
          style={{ left: `${p.x}%`, top: `${p.y}%`, transform: `rotate(${p.r}deg) scale(${p.s})`, animationDelay: `${p.d}s` }}
        >
          <path d="M10 1 C 18 9, 18 21, 10 29 C 2 21, 2 9, 10 1 Z" fill="currentColor" />
          <path d="M10 3 L 10 27" stroke="#060a22" strokeOpacity={0.35} strokeWidth={0.8} />
        </svg>
      ))}
      {/* lotus at the foot of the wheel */}
      <svg viewBox="0 0 120 60" className="absolute right-[8%] bottom-6 hidden w-28 text-star/80 lg:block">
        {[-60, -35, -12, 12, 35, 60].map((a) => (
          <path key={a} d="M60 56 C 50 40, 52 18, 60 6 C 68 18, 70 40, 60 56 Z" fill="currentColor" fillOpacity={0.55} transform={`rotate(${a} 60 56)`} />
        ))}
        <path d="M60 56 C 52 40, 54 20, 60 10 C 66 20, 68 40, 60 56 Z" fill="currentColor" />
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ the rashi wheel */

/** Planet abbreviations as written in a North Indian kundali. */
const GRAHAS = ["सू", "चं", "मं", "बु", "गु", "शु", "श", "रा", "के"];

const polar = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [Math.round(r * Math.cos(a) * 100) / 100, Math.round(r * Math.sin(a) * 100) / 100] as const;
};

function RashiWheel() {
  const gold = "#f2c65a";
  return (
    <svg viewBox="-300 -300 600 600" className="w-full drop-shadow-[0_0_30px_rgba(242,198,90,0.25)]" aria-hidden>
      <defs>
        <filter id="jy-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <radialGradient id="jy-core" r="0.5">
          <stop offset="0" stopColor="#ffe9a8" stopOpacity="0.9" />
          <stop offset="0.35" stopColor="#f2c65a" stopOpacity="0.35" />
          <stop offset="1" stopColor="#f2c65a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="jy-disc" r="0.5">
          <stop offset="0.6" stopColor="#0b1236" />
          <stop offset="1" stopColor="#151d52" />
        </radialGradient>
      </defs>

      <circle r="292" fill="url(#jy-disc)" opacity="0.85" />

      {/* outer ring: twelve rashis, slowly turning */}
      <g className="origin-center motion-safe:animate-orbit" style={{ transformBox: "fill-box" }}>
        <g stroke={gold} fill="none" filter="url(#jy-glow)">
          <circle r="288" strokeWidth="1.5" />
          <circle r="276" strokeWidth="0.6" strokeOpacity="0.6" />
          <circle r="232" strokeWidth="1.2" />
          {Array.from({ length: 72 }, (_, i) => {
            const [x1, y1] = polar(288, i * 5);
            const [x2, y2] = polar(i % 6 === 0 ? 276 : 282, i * 5);
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="0.8" strokeOpacity="0.7" />;
          })}
          {Array.from({ length: 12 }, (_, i) => {
            const [x1, y1] = polar(276, i * 30);
            const [x2, y2] = polar(232, i * 30);
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="1" />;
          })}
        </g>
        {rashis.map((r, i) => {
          const mid = i * 30 + 15;
          const [x, y] = polar(254, mid);
          const flip = mid > 90 && mid < 270;
          return (
            <text
              key={r.id}
              x={x}
              y={y}
              transform={`rotate(${flip ? mid + 180 : mid} ${x} ${y})`}
              textAnchor="middle"
              dominantBaseline="central"
              fill={gold}
              fontSize="21"
              className="font-heritage"
            >
              {r.nameHindi}
            </text>
          );
        })}
      </g>

      {/* middle ring: twenty-seven nakshatras */}
      <g stroke={gold} fill="none" filter="url(#jy-glow)">
        <circle r="206" strokeWidth="1" strokeOpacity="0.8" />
        {Array.from({ length: 27 }, (_, i) => {
          const [x1, y1] = polar(232, (i * 360) / 27);
          const [x2, y2] = polar(206, (i * 360) / 27);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="0.7" strokeOpacity="0.7" />;
        })}
      </g>
      {Array.from({ length: 27 }, (_, i) => {
        const [x, y] = polar(219, (i + 0.5) * (360 / 27));
        return <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 2.6 : 1.6} fill="#f7d57a" filter="url(#jy-glow)" />;
      })}

      {/* navagraha around the chart */}
      {GRAHAS.map((g, i) => {
        const [x, y] = polar(176, i * 40);
        return (
          <text key={g} x={x} y={y} textAnchor="middle" dominantBaseline="central" fill="#f7d57a" fontSize="24" fontWeight="600" filter="url(#jy-glow)">
            {g}
          </text>
        );
      })}

      {/* a North Indian kundali at the centre */}
      <g stroke={gold} fill="none" strokeWidth="1.4" filter="url(#jy-glow)">
        <rect x="-118" y="-118" width="236" height="236" />
        <path d="M-118 -118 L118 118 M118 -118 L-118 118" />
        <path d="M0 -118 L118 0 L0 118 L-118 0 Z" />
      </g>
      <circle r="70" fill="url(#jy-core)" />
      <g stroke={gold} strokeWidth="1" fill="none" filter="url(#jy-glow)">
        <circle r="16" />
        {Array.from({ length: 12 }, (_, i) => {
          const [x1, y1] = polar(20, i * 30);
          const [x2, y2] = polar(i % 3 === 0 ? 40 : 30, i * 30);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
      </g>
      <circle r="6" fill="#ffe9a8" />
    </svg>
  );
}
