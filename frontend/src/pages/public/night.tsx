import { useId, type ReactNode } from "react";

/*
 * The night-sky look of the public Jyotish guide, shared by its hero and every later section:
 * gold-on-indigo headings, glass cards, gold buttons, and decorative SVG (a shaded Moon, star
 * fields, phases of the Moon). All drawings are aria-hidden and drawn inline: no image downloads.
 */

/** The gold fill alone, for a control that sets its own display (e.g. hidden until sm). */
export const GOLD_FILL = "rounded-lg bg-gradient-to-b from-[#f7d57a] to-[#e3a93a] text-night-950 shadow-lg shadow-star/20 hover:from-[#fbe09a] hover:to-[#eab54d]";

/** Gold gradient call to action. */
export const GOLD_BTN = `inline-flex items-center justify-center gap-2 ${GOLD_FILL}`;

/** Outline button on the night background. */
export const GHOST_BTN = "inline-flex items-center justify-center gap-2 rounded-lg border border-cream/40 text-cream hover:bg-cream/10";

/** A translucent card with a faint gold edge. */
export const GLASS = "rounded-2xl border border-star/20 bg-night-900/60 shadow-xl shadow-black/30 backdrop-blur";

/** Small pill label above a section heading. */
export function Kicker({ children, center = false }: { children: ReactNode; center?: boolean }) {
  return (
    <p className={center ? "flex justify-center" : undefined}>
      <span className="inline-flex rounded-full border border-star/50 bg-night-900/60 px-4 py-1.5 font-sans text-sm text-star backdrop-blur">{children}</span>
    </p>
  );
}

/** Section heading with one italic gold phrase. */
export function NightHeading({ id, before, accent, as: Tag = "h2", className = "" }: { id?: string; before: string; accent: string; as?: "h2" | "h3"; className?: string }) {
  return (
    <Tag id={id} className={`font-heritage leading-[1.1] font-bold text-balance text-cream [text-shadow:0_0_24px_rgba(242,198,90,0.15)] ${className}`}>
      {before} <em className="font-normal text-star italic">{accent}</em>
    </Tag>
  );
}

/** A thin gold rule with a four-pointed star at its centre, between sections. */
export function StarRule() {
  return (
    <div className="mx-auto flex max-w-xs items-center gap-3 text-star/70" aria-hidden>
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-current" />
      <svg viewBox="0 0 20 20" className="size-4">
        <path d="M10 0 L12 8 L20 10 L12 12 L10 20 L8 12 L0 10 L8 8 Z" fill="currentColor" />
      </svg>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-current" />
    </div>
  );
}

/** Deterministic star positions (percent x, percent y, size), so renders and screenshots are stable. */
function starsFor(seed: number, count: number): [number, number, number][] {
  let s = seed;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  return Array.from({ length: count }, () => [Math.round(rnd() * 1000) / 10, Math.round(rnd() * 1000) / 10, 0.5 + rnd() * 0.8]);
}

/** A scattering of faint gold stars behind a section's content. */
export function StarField({ seed = 1, count = 28 }: { seed?: number; count?: number }) {
  return (
    <svg className="pointer-events-none absolute inset-0 -z-10 size-full" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden>
      {starsFor(seed, count).map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r * 0.12} fill="#f2c65a" opacity={0.25 + (i % 4) * 0.12} />
      ))}
    </svg>
  );
}

/**
 * The full Moon as seen from India: a lit disc with limb darkening, the dark maria (Imbrium,
 * Serenitatis, Tranquillitatis, Procellarum, Nubium, Crisium), a few rayed craters (Tycho,
 * Copernicus, Kepler) and a fine noise texture for the regolith, inside a soft halo.
 */
export function MoonArt({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const u = (name: string) => `url(#${name}-${id})`;
  return (
    <svg viewBox="-130 -130 260 260" className={className} aria-hidden>
      <defs>
        <radialGradient id={`halo-${id}`} r="0.5">
          <stop offset="0.6" stopColor="#dfe6ff" stopOpacity="0.28" />
          <stop offset="1" stopColor="#dfe6ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`body-${id}`} cx="0.42" cy="0.4" r="0.62">
          <stop offset="0" stopColor="#fbf8ef" />
          <stop offset="0.55" stopColor="#e6e0cf" />
          <stop offset="0.85" stopColor="#c4bca6" />
          <stop offset="1" stopColor="#9c947f" />
        </radialGradient>
        <radialGradient id={`limb-${id}`} r="0.5">
          <stop offset="0.72" stopColor="#1a1838" stopOpacity="0" />
          <stop offset="1" stopColor="#1a1838" stopOpacity="0.45" />
        </radialGradient>
        <filter id={`soft-${id}`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <filter id={`grain-${id}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="4" seed="11" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.4  0 0 0 0 0.36  0 0 0 1.1 -0.45" result="spots" />
          <feComposite in="spots" in2="SourceGraphic" operator="in" />
        </filter>
        <clipPath id={`disc-${id}`}>
          <circle r="100" />
        </clipPath>
      </defs>

      <circle r="130" fill={u("halo")} />
      <circle r="100" fill={u("body")} />
      <g clipPath={u("disc")}>
        {/* maria: Imbrium, Serenitatis, Tranquillitatis, Crisium, Fecunditatis, Nectaris, Procellarum, Nubium, Humorum */}
        <g fill="#7f7968" filter={u("soft")}>
          <path opacity="0.5" d="M-66 -50 C-58 -66 -36 -70 -22 -60 C-12 -54 -6 -46 -12 -36 C-16 -28 -10 -22 -20 -16 C-32 -10 -42 -18 -52 -14 C-64 -12 -74 -22 -72 -34 C-71 -40 -70 -46 -66 -50 Z" />
          <path opacity="0.48" d="M2 -52 C12 -60 28 -58 34 -48 C40 -38 34 -26 24 -24 C14 -22 4 -30 0 -38 C-2 -44 -2 -48 2 -52 Z" />
          <path opacity="0.45" d="M18 -20 C30 -26 44 -22 50 -12 C56 -2 50 6 42 10 C34 16 30 26 20 22 C10 18 12 8 8 2 C4 -6 8 -16 18 -20 Z" />
          <path opacity="0.55" d="M60 -30 C68 -34 78 -28 78 -18 C78 -10 70 -6 62 -10 C56 -14 54 -24 60 -30 Z" />
          <path opacity="0.38" d="M44 16 C52 12 62 18 62 30 C62 42 54 52 46 48 C38 44 36 32 38 24 C40 20 41 18 44 16 Z" />
          <path opacity="0.35" d="M14 28 C22 26 30 32 28 42 C26 50 16 50 12 44 C8 38 8 30 14 28 Z" />
          <path opacity="0.42" d="M-94 -26 C-84 -40 -70 -30 -62 -14 C-56 -2 -52 14 -58 28 C-64 42 -72 54 -84 56 C-94 58 -100 40 -100 18 C-100 0 -100 -16 -94 -26 Z" />
          <path opacity="0.36" d="M-36 20 C-26 14 -12 18 -10 30 C-8 42 -18 50 -30 48 C-40 46 -46 38 -44 30 C-43 25 -40 22 -36 20 Z" />
          <path opacity="0.36" d="M-66 34 C-58 30 -50 36 -52 44 C-54 52 -62 54 -68 48 C-72 44 -71 37 -66 34 Z" />
        </g>
        {/* regolith texture */}
        <circle r="100" fill="#fff" filter={u("grain")} opacity="0.55" />
        {/* the faint ray system of Tycho */}
        <g stroke="#fffdf4" strokeOpacity="0.14" strokeWidth="1.4" strokeLinecap="round" filter={u("soft")}>
          {[-150, -115, -80, -40, -5, 30, 70, 110, 140].map((deg) => {
            const a = (deg * Math.PI) / 180;
            return <line key={deg} x1={-14} y1={62} x2={Math.round((-14 + Math.cos(a) * 70) * 10) / 10} y2={Math.round((62 + Math.sin(a) * 70) * 10) / 10} />;
          })}
        </g>
        {/* bright young craters: Tycho, Copernicus, Kepler, Aristarchus, and smaller ones */}
        {[
          [-14, 62, 4.5],
          [-30, -4, 4],
          [-52, -2, 2.6],
          [-62, -30, 2.2],
          [24, 70, 3],
          [58, 34, 2.4],
          [-20, -80, 2.2],
          [70, -48, 2],
        ].map(([x, y, r], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={r * 2.2} fill="#fffaf0" opacity="0.18" />
            <circle cx={x} cy={y} r={r} fill="#a59e89" opacity="0.7" />
            <path d={`M${x - r} ${y} A${r} ${r} 0 0 1 ${x + r} ${y}`} fill="none" stroke="#5e5848" strokeOpacity="0.55" strokeWidth="0.8" />
            <path d={`M${x + r} ${y} A${r} ${r} 0 0 1 ${x - r} ${y}`} fill="none" stroke="#fffdf4" strokeOpacity="0.75" strokeWidth="0.9" />
          </g>
        ))}
        <circle r="100" fill={u("limb")} />
      </g>
    </svg>
  );
}

/** The lit part of the Moon at phase f (0 new, 0.5 full, 1 new again), for a disc of radius r. */
export function litPath(r: number, f: number): string {
  const waxing = f <= 0.5;
  const k = Math.cos(2 * Math.PI * f);
  const rx = Math.round(Math.abs(k) * r * 100) / 100;
  // Lit limb on the right while waxing, on the left while waning; the terminator closes it.
  const limbSweep = waxing ? 1 : 0;
  const termSweep = waxing ? (k > 0 ? 0 : 1) : k > 0 ? 1 : 0;
  return `M0 ${-r} A${r} ${r} 0 0 ${limbSweep} 0 ${r} A${rx} ${r} 0 0 ${termSweep} 0 ${-r} Z`;
}

/** A row of Moon phases from new to full and back: the thirty tithis are this cycle. */
export function MoonPhases({ className = "" }: { className?: string }) {
  const phases = [0.04, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 0.96];
  return (
    <svg viewBox={`0 0 ${phases.length * 44} 44`} className={className} aria-hidden>
      {phases.map((f, i) => (
        <g key={f} transform={`translate(${i * 44 + 22} 22)`}>
          <circle r="16" fill="#151d52" stroke="#f2c65a" strokeOpacity="0.35" strokeWidth="0.8" />
          <path d={litPath(16, f)} fill={i === 4 ? "#f7e7b4" : "#f2d98a"} />
        </g>
      ))}
    </svg>
  );
}

/** A lotus in gold, for the foot of a night section. */
export function Lotus({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 60" className={className} aria-hidden>
      {[-60, -35, -12, 12, 35, 60].map((a) => (
        <path key={a} d="M60 56 C 50 40, 52 18, 60 6 C 68 18, 70 40, 60 56 Z" fill="currentColor" fillOpacity={0.55} transform={`rotate(${a} 60 56)`} />
      ))}
      <path d="M60 56 C 52 40, 54 20, 60 10 C 66 20, 68 40, 60 56 Z" fill="currentColor" />
    </svg>
  );
}
