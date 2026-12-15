import { useId } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, ArrowUpRight, CalendarDays, Clock, MapPin, ShieldCheck, Sparkles, Sun, type LucideIcon } from "lucide-react";
import { rashis } from "../../lib/astrology/rashis";
import { GHOST_BTN, GOLD_BTN, Kicker, Lotus, MoonArt } from "./night";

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
      className="relative isolate overflow-hidden bg-night-950 bg-[radial-gradient(ellipse_at_68%_42%,#1a2563_0%,#111a4c_30%,#0a1035_62%,#050820_100%)] px-4 pt-16 pb-20 text-cream sm:pt-20 lg:pb-28"
    >
      <SkyBackdrop />
      <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <div>
          <div className="motion-safe:animate-rise">
            <Kicker>{k("kicker")}</Kicker>
          </div>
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
                className={`${GOLD_BTN} px-5 py-3 font-sans text-sm font-bold sm:col-span-3`}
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
              className={`${GOLD_BTN} px-7 py-3.5 whitespace-nowrap ${btnText}`}
            >
              {startLabel}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <a
              href="#nakshatras"
              className={`${GHOST_BTN} px-7 py-3.5 whitespace-nowrap ${btnText}`}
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

/** Deterministic pseudo-random numbers, so every render (and every screenshot) draws the same sky. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

const r1 = seeded(42);
/** Stars as [x%, y%, size px, twinkle delay s or null, tint]. */
const STARS = Array.from({ length: 110 }, (_, i) => {
  const x = Math.round(r1() * 1000) / 10;
  const y = Math.round(r1() * 1000) / 10;
  const size = r1() < 0.12 ? 2.4 : r1() < 0.4 ? 1.6 : 1;
  const twinkle = i % 3 === 0 ? Math.round(r1() * 60) / 10 : null;
  const tint = i % 4 === 0 ? "#f7d57a" : i % 4 === 1 ? "#cfd8ff" : "#ffffff";
  return { x, y, size, twinkle, tint };
});

/** Constellations around the wheel, in percent of the hero. */
const CONSTELLATIONS: readonly (readonly [number, number])[][] = [
  [[60, 22], [63, 18], [66, 20], [68, 15], [71, 17], [73, 12]],
  [[86, 40], [89, 36], [92, 39], [95, 34], [97, 37]],
  [[52, 62], [54, 56], [57, 60], [59, 54]],
  [[54, 92], [57, 87], [60, 90], [63, 85]],
];

const PETALS: readonly { x: number; y: number; w: number; r: number; d: number }[] = [
  { x: 55, y: 70, w: 34, r: -30, d: 0 },
  { x: 92, y: 62, w: 40, r: 25, d: -5 },
  { x: 89, y: 20, w: 26, r: 60, d: -9 },
  { x: 62, y: 86, w: 30, r: 10, d: -3 },
  { x: 97, y: 80, w: 24, r: -45, d: -7 },
  { x: 74, y: 92, w: 22, r: 35, d: -11 },
  { x: 48, y: 82, w: 20, r: -60, d: -6 },
];

/** Gold petal with a soft gradient and a central vein. */
function Petal({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 40 60" className="w-full drop-shadow-[0_0_6px_rgba(242,198,90,0.45)]">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fdf0c4" />
          <stop offset="0.5" stopColor="#e9bd5c" />
          <stop offset="1" stopColor="#a8742a" />
        </linearGradient>
      </defs>
      <path d="M20 2 C 36 16, 38 40, 20 58 C 2 40, 4 16, 20 2 Z" fill={`url(#${id})`} />
      <path d="M20 6 C 22 24, 22 40, 20 54" stroke="#7a5420" strokeOpacity={0.45} strokeWidth={1.1} fill="none" />
    </svg>
  );
}

/** A faint sacred-geometry mandala: nested circles, two twelve-pointed stars and their chords. */
function Mandala() {
  const pts = (r: number, n: number, off = 0) =>
    Array.from({ length: n }, (_, i) => {
      const a = ((i * 360) / n + off - 90) * (Math.PI / 180);
      return [Math.round(r * Math.cos(a) * 10) / 10, Math.round(r * Math.sin(a) * 10) / 10] as const;
    });
  const outer = pts(190, 12);
  return (
    <svg viewBox="-200 -200 400 400" className="size-full">
      <g stroke="#f2c65a" fill="none" strokeWidth={0.8}>
        <circle r={190} />
        <circle r={150} />
        <circle r={96} strokeOpacity={0.7} />
        <polygon points={pts(190, 12).filter((_, i) => i % 2 === 0).map((p) => p.join(",")).join(" ")} />
        <polygon points={pts(190, 12).filter((_, i) => i % 2 === 1).map((p) => p.join(",")).join(" ")} />
        <polygon points={pts(150, 6, 30).map((p) => p.join(",")).join(" ")} />
        {outer.map(([x, y], i) => {
          const [x2, y2] = outer[(i + 5) % 12];
          return <line key={i} x1={x} y1={y} x2={x2} y2={y2} strokeOpacity={0.55} />;
        })}
      </g>
      {outer.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={2.4} fill="#f7d57a" />
      ))}
    </svg>
  );
}

/** Nebula clouds along the bottom of the hero, drawn from fractal noise and coloured purple and teal. */
function Nebula() {
  const id = useId().replace(/:/g, "");
  const layer = (seed: number, color: [number, number, number], cx: string, cy: string, rx: string, ry: string, strength: number) => (
    <g>
      <defs>
        <filter id={`nf${seed}-${id}`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.0035 0.009" numOctaves={5} seed={seed} />
          <feColorMatrix type="matrix" values={`0 0 0 0 ${color[0]}  0 0 0 0 ${color[1]}  0 0 0 0 ${color[2]}  0 0 0 ${strength} -0.62`} />
        </filter>
        <radialGradient id={`nm${seed}-${id}`} cx={cx} cy={cy} rx={rx} ry={ry} gradientUnits="objectBoundingBox">
          <stop offset="0" stopColor="#fff" stopOpacity={1} />
          <stop offset="0.6" stopColor="#fff" stopOpacity={0.55} />
          <stop offset="1" stopColor="#fff" stopOpacity={0} />
        </radialGradient>
        <mask id={`nk${seed}-${id}`}>
          <rect width="1600" height="500" fill={`url(#nm${seed}-${id})`} />
        </mask>
      </defs>
      <rect width="1600" height="500" filter={`url(#nf${seed}-${id})`} mask={`url(#nk${seed}-${id})`} />
    </g>
  );
  return (
    <svg viewBox="0 0 1600 500" preserveAspectRatio="xMidYMax slice" className="size-full">
      {layer(5, [0.4, 0.2, 0.78], "0.85", "0.95", "0.55", "0.95", 2.1)}
      {layer(9, [0.08, 0.58, 0.6], "0.68", "1.02", "0.3", "0.65", 2)}
      {layer(13, [0.36, 0.18, 0.7], "0.05", "1", "0.32", "0.7", 1.9)}
      {layer(17, [0.12, 0.5, 0.62], "0.97", "0.75", "0.18", "0.55", 1.8)}
    </svg>
  );
}

function SkyBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden>
      {/* the blue haze behind the wheel */}
      <div className="absolute top-[8%] right-[-6%] size-[70vmax] max-h-[900px] max-w-[900px] rounded-full bg-[radial-gradient(closest-side,rgba(60,80,190,0.35),rgba(30,40,120,0.15)_55%,transparent)]" />

      {/* sacred geometry behind the heading */}
      <div className="absolute top-[6%] left-[36%] hidden size-[420px] opacity-[0.16] lg:block">
        <div className="size-full origin-center motion-safe:animate-orbit-rev">
          <Mandala />
        </div>
      </div>

      {/* stars, some twinkling */}
      {STARS.map((s, i) => (
        <span
          key={i}
          className={`absolute rounded-full ${s.twinkle !== null ? "motion-safe:animate-twinkle" : ""}`}
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.size,
            height: s.size,
            background: s.tint,
            opacity: s.size > 2 ? 0.95 : 0.6,
            boxShadow: s.size > 2 ? `0 0 6px 1px ${s.tint}` : undefined,
            animationDelay: s.twinkle !== null ? `${-s.twinkle}s` : undefined,
          }}
        />
      ))}

      {/* constellations */}
      <svg className="absolute inset-0 hidden size-full lg:block" preserveAspectRatio="none" viewBox="0 0 100 100">
        {CONSTELLATIONS.map((pts, i) => (
          <polyline
            key={i}
            points={pts.map(([x, y]) => `${x},${y}`).join(" ")}
            fill="none"
            stroke="#f2c65a"
            strokeOpacity={0.4}
            strokeWidth={0.7}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {CONSTELLATIONS.flatMap((pts, i) =>
        pts.map(([x, y], j) => (
          <span
            key={`${i}-${j}`}
            className="absolute hidden size-3 -translate-x-1/2 -translate-y-1/2 motion-safe:animate-twinkle lg:block"
            style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${-((i * 5 + j) % 7) * 0.6}s` }}
          >
            <svg viewBox="-10 -10 20 20" className="size-full drop-shadow-[0_0_4px_rgba(247,213,122,0.9)]">
              <path d="M0 -10 L1.4 -1.4 L10 0 L1.4 1.4 L0 10 L-1.4 1.4 L-10 0 L-1.4 -1.4 Z" fill="#fbe6a6" />
            </svg>
          </span>
        )),
      )}

      {/* a shooting star now and then */}
      <span className="absolute top-[10%] left-[30%] hidden h-px w-40 rotate-[24deg] bg-gradient-to-r from-transparent via-[#cfd8ff] to-white opacity-0 motion-safe:block motion-safe:animate-shoot" />

      {/* the Moon, with its glow breathing */}
      <div className="absolute top-2 right-1 size-24 sm:top-4 sm:right-[3%] sm:size-32 lg:size-44 xl:size-52">
        <div className="absolute -inset-1/3 rounded-full bg-[radial-gradient(closest-side,rgba(200,215,255,0.45),rgba(150,170,255,0.15)_55%,transparent)] motion-safe:animate-glow" />
        <MoonArt className="relative size-full" />
      </div>

      {/* nebula clouds */}
      <div className="absolute inset-x-0 bottom-0 h-[50%] motion-safe:animate-cloud">
        <Nebula />
      </div>
      {/* fade into the page below, so the hero has no hard lower edge */}
      <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-night-950" />

      {/* drifting petals */}
      {PETALS.map((p, i) => (
        <div
          key={i}
          className="absolute hidden sm:block"
          style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.w, transform: `rotate(${p.r}deg)` }}
        >
          <div className="motion-safe:animate-drift" style={{ animationDelay: `${p.d}s` }}>
            <Petal id={`jy-petal-${i}`} />
          </div>
        </div>
      ))}

      {/* lotus resting on the clouds */}
      <div className="absolute right-[7%] bottom-10 hidden w-36 lg:block xl:w-44">
        <div className="absolute inset-0 -z-10 scale-150 rounded-full bg-[radial-gradient(closest-side,rgba(242,198,90,0.35),transparent)] motion-safe:animate-glow" />
        <Lotus className="w-full text-[#f2c65a] drop-shadow-[0_0_10px_rgba(242,198,90,0.55)]" />
      </div>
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

const r2 = seeded(7);
/** Dust along a tilted ellipse just outside the wheel, brightest at the head of the trail. */
const DUST = Array.from({ length: 170 }, () => {
  const t = r2();
  const a = ((-70 + t * 200) * Math.PI) / 180;
  const jitter = (r2() - 0.5) * 22;
  const rx = 318 + jitter;
  const ry = 300 + jitter;
  const x0 = rx * Math.cos(a);
  const y0 = ry * Math.sin(a);
  const tilt = (-18 * Math.PI) / 180;
  return {
    x: Math.round((x0 * Math.cos(tilt) - y0 * Math.sin(tilt)) * 10) / 10,
    y: Math.round((x0 * Math.sin(tilt) + y0 * Math.cos(tilt)) * 10) / 10,
    r: Math.round((0.6 + r2() * 1.6) * 10) / 10,
    o: Math.round((0.15 + 0.75 * (1 - t) * r2()) * 100) / 100,
  };
});

function RashiWheel() {
  const gold = "#f2c65a";
  return (
    <svg viewBox="-300 -300 600 600" overflow="visible" className="w-full overflow-visible drop-shadow-[0_0_30px_rgba(242,198,90,0.25)]" aria-hidden>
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

      {/* a trail of gold dust sweeping round the wheel */}
      <g className="origin-center motion-safe:animate-swirl" style={{ transformBox: "view-box" }}>
        {DUST.map((d, i) => (
          <circle key={i} cx={d.x} cy={d.y} r={d.r} fill="#f7d57a" opacity={d.o} />
        ))}
      </g>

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
