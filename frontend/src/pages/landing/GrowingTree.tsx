import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import { buttonClass } from "../../components/ui/Button";

/**
 * The landing page's family tree, drawn the way a family builds one: the grandparents, their
 * marriage, the line down to their sons, the daughters-in-law, the grandchildren, and finally the
 * kinship the app can name, traced along the tree (Suresh is Aarav's dādā). It plays once when it scrolls into view and
 * can be replayed. Visitors who prefer reduced motion (or browsers without IntersectionObserver)
 * get the finished tree; the hiding CSS lives in index.css under .gt-* and only applies with
 * prefers-reduced-motion: no-preference.
 *
 * The family is the illustrative Sharma family also used by the demo seed data.
 */

const W = 150; // card width (SVG units)
const H = 64; // card height
const LAST_STAGE = 8;
/** When each stage starts, in ms after the tree comes into view (index = stage - 1). */
const STAGE_AT = [0, 600, 1300, 2100, 2800, 3500, 4300, 5400];

type Person = {
  id: string;
  en: string;
  hi: string;
  x: number;
  y: number;
  stage: number;
  years?: string; // shown only for those who have passed away; living relatives stay private
};

const PEOPLE: Person[] = [
  { id: "suresh", en: "Suresh Sharma", hi: "सुरेश शर्मा", x: 235, y: 30, stage: 1, years: "1938–2011" },
  { id: "kamala", en: "Kamala Sharma", hi: "कमला शर्मा", x: 415, y: 30, stage: 2, years: "1942–2019" },
  { id: "ramesh", en: "Ramesh Sharma", hi: "रमेश शर्मा", x: 20, y: 190, stage: 4 },
  { id: "mahesh", en: "Mahesh Sharma", hi: "महेश शर्मा", x: 450, y: 190, stage: 4 },
  { id: "sunita", en: "Sunita Sharma", hi: "सुनीता शर्मा", x: 200, y: 190, stage: 5 },
  { id: "geeta", en: "Geeta Sharma", hi: "गीता शर्मा", x: 630, y: 190, stage: 5 },
  { id: "aarav", en: "Aarav Sharma", hi: "आरव शर्मा", x: 30, y: 350, stage: 7 },
  { id: "anaya", en: "Anaya Sharma", hi: "अनया शर्मा", x: 190, y: 350, stage: 7 },
  { id: "kabir", en: "Kabir Sharma", hi: "कबीर शर्मा", x: 540, y: 350, stage: 7 },
];

/** Connecting lines; "marriage" lines are drawn double, as in the tree viewer. */
const LINES: { d: string; stage: number; marriage?: boolean }[] = [
  { d: "M385 62 H415", stage: 2, marriage: true },
  { d: "M400 62 V135", stage: 3 },
  { d: "M400 135 H95 V190", stage: 3 },
  { d: "M400 135 H525 V190", stage: 3 },
  { d: "M170 222 H200", stage: 5, marriage: true },
  { d: "M600 222 H630", stage: 5, marriage: true },
  { d: "M185 222 V310", stage: 6 },
  { d: "M185 310 H105 V350", stage: 6 },
  { d: "M185 310 H265 V350", stage: 6 },
  { d: "M615 222 V350", stage: 6 },
];

/** Marriage rings between husband and wife; their children hang from the ring (ADR-0037). */
const RINGS: { x: number; y: number; stage: number }[] = [
  { x: 400, y: 62, stage: 2 },
  { x: 185, y: 222, stage: 5 },
  { x: 615, y: 222, stage: 5 },
];

/** "Son" / "Daughter" on each line down from the parents, as in the tree viewer. */
const ROLES: { id: string; sex: "male" | "female" }[] = [
  { id: "ramesh", sex: "male" },
  { id: "mahesh", sex: "male" },
  { id: "aarav", sex: "male" },
  { id: "anaya", sex: "female" },
  { id: "kabir", sex: "male" },
];
const KIN = new Set(["suresh", "ramesh", "aarav"]);

interface Sample {
  box: string;
  people: Person[];
  lines: typeof LINES;
  rings: typeof RINGS;
  /** The line the kinship is traced along: Aarav, up through his father Ramesh, to Suresh. */
  kin: string;
}

const WIDE: Sample = { box: "0 0 800 430", people: PEOPLE, lines: LINES, rings: RINGS, kin: "M105 350 V310 H185 V222 H170 M95 190 V135 H400 V62 H385" };

/** On a phone: one branch of the same family, two cards across, so every name is readable (audit item 23). */
const NARROW_AT: Record<string, [number, number]> = { suresh: [6, 12], kamala: [184, 12], ramesh: [6, 150], sunita: [184, 150], aarav: [6, 288], anaya: [184, 288] };
const NARROW: Sample = {
  box: "0 0 340 364",
  people: PEOPLE.filter((p) => NARROW_AT[p.id]).map((p) => ({ ...p, x: NARROW_AT[p.id]![0], y: NARROW_AT[p.id]![1] })),
  lines: [
    { d: "M156 44 H184", stage: 2, marriage: true },
    { d: "M170 44 V108 H81 V150", stage: 3 },
    { d: "M156 182 H184", stage: 5, marriage: true },
    { d: "M170 182 V246 H81 V288", stage: 6 },
    { d: "M170 246 H259 V288", stage: 6 },
  ],
  rings: [
    { x: 170, y: 44, stage: 2 },
    { x: 170, y: 182, stage: 5 },
  ],
  kin: "M81 288 V246 H170 V182 H156 M81 150 V108 H170 V44 H156",
};

function startsFinished() {
  return (
    typeof window === "undefined" ||
    typeof IntersectionObserver === "undefined" ||
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

export function GrowingTree() {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const timers = useRef<{ ids: number[] }>({ ids: [] });
  const [stage, setStage] = useState(() => (startsFinished() ? LAST_STAGE : 0));

  const play = useCallback(() => {
    timers.current.ids.forEach(window.clearTimeout);
    setStage(0);
    timers.current.ids = STAGE_AT.map((at, i) => window.setTimeout(() => setStage(i + 1), at + 120));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || startsFinished()) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          play();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    const pending = timers.current;
    return () => {
      io.disconnect();
      pending.ids.forEach(window.clearTimeout);
    };
  }, [play]);

  const shown = PEOPLE.filter((p) => stage >= p.stage).length;
  const generations = stage >= 7 ? 3 : stage >= 4 ? 2 : stage >= 1 ? 1 : 0;
  const kin = stage >= LAST_STAGE;

  return (
    <div className="overflow-hidden rounded-2xl border border-cocoa/10 bg-white shadow-2xl shadow-cocoa/15">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-cocoa/10 px-4 py-3 font-sans">
        <p className="font-display text-lg font-bold text-cocoa">{t("landing.archive.tree.title")}</p>
        <div className="flex items-center gap-4 text-sm text-umber print:hidden">
          <span aria-hidden className="tabular-nums max-sm:hidden">
            <strong className="text-cocoa">{shown}</strong> {t("landing.archive.tree.people", { count: shown })} ·{" "}
            <strong className="text-cocoa">{generations}</strong> {t("landing.archive.tree.generations", { count: generations })}
          </span>
          <button
            type="button"
            onClick={play}
            className={buttonClass("secondary", "sm")}
          >
            <RotateCcw className="size-4" aria-hidden />
            {t("landing.archive.tree.replay")}
          </button>
        </div>
      </div>

      <div ref={ref} className="bg-[radial-gradient(circle,rgba(107,90,74,0.12)_1px,transparent_1px)] bg-[length:18px_18px] px-3 py-4">
        <div role="img" aria-label={t("landing.archive.alt")} className="hidden sm:block">
          <Drawing sample={WIDE} stage={stage} />
        </div>
        <div role="img" aria-label={t("pub.sampleAlt")} className="mx-auto max-w-sm sm:hidden">
          <Drawing sample={NARROW} stage={stage} />
        </div>
      </div>
      <p
        className={`gt-node mx-auto mb-4 w-fit max-w-[92%] rounded-lg bg-rust px-4 py-2 text-center text-base text-cream${kin ? " is-on" : ""}`}
        aria-hidden
      >
        {t("landing.archive.tree.kin")}
      </p>
    </div>
  );
}

function Drawing({ sample, stage }: { sample: Sample; stage: number }) {
  const { t, i18n } = useTranslation();
  const hindi = i18n.language.startsWith("hi");
  const on = (s: number) => (stage >= s ? " is-on" : "");
  const kin = stage >= LAST_STAGE;
  return (
    <svg viewBox={sample.box} className="block h-auto w-full font-sans" aria-hidden>
      {sample.lines.map((l, i) => (
        <path
          key={i}
          d={l.d}
          pathLength={1}
          fill="none"
          stroke="#a08868"
          strokeWidth={l.marriage ? 5 : 2}
          className={`gt-line${on(l.stage)}`}
          style={{ transitionDelay: `${(i % 3) * 120}ms` } as CSSProperties}
        />
      ))}
      {sample.lines.filter((l) => l.marriage).map((l, i) => (
        // the inner white stroke turns the thick line into a double "married" line
        <path key={`m${i}`} d={l.d} pathLength={1} fill="none" stroke="#fff" strokeWidth={1.5} className={`gt-line${on(l.stage)}`} />
      ))}

      <path
        d={sample.kin}
        pathLength={1}
        fill="none"
        stroke="var(--color-rust)"
        strokeWidth={4}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={`gt-kin${kin ? " is-on" : ""}`}
      />

      {sample.rings.map((r) => (
        <g key={`${r.x}-${r.y}`} className={`gt-mark${on(r.stage)}`} transform={`translate(${r.x} ${r.y})`} fill="none" stroke="var(--color-rust)" strokeWidth={1.5}>
          <circle r={9} fill="#fff" strokeWidth={1.8} />
          <circle cx={-2.6} r={3.8} />
          <circle cx={2.6} r={3.8} />
        </g>
      ))}
      {ROLES.map((r) => {
        const p = sample.people.find((x) => x.id === r.id);
        if (!p) return null;
        const label = t(`treeView.childRole.${r.sex}`);
        const w = Math.max(44, label.length * 7.5 + 18);
        return (
          <g key={`role-${r.id}`} className={`gt-mark${on(p.stage)}`} transform={`translate(${p.x + W / 2 - w / 2} ${p.y - 24})`}>
            <rect width={w} height={20} rx={10} fill="#fff" stroke="var(--color-umber)" />
            <text x={w / 2} y={14.5} fontSize={12.5} fontWeight={600} textAnchor="middle" fill="var(--color-umber)">
              {label}
            </text>
          </g>
        );
      })}

      {sample.people.map((p, i) => {
        const primary = hindi ? p.hi : p.en;
        const secondary = hindi ? p.en : p.hi;
        const lit = kin && KIN.has(p.id);
        return (
          <g
            key={p.id}
            className={`gt-node${on(p.stage)}`}
            style={{ transitionDelay: `${(i % 2) * 140}ms` } as CSSProperties}
          >
            <rect
              x={p.x}
              y={p.y}
              width={W}
              height={H}
              rx={8}
              fill={lit ? "#fbe3d6" : "#fffdf8"}
              stroke={lit ? "var(--color-rust)" : "#d9cbb4"}
              strokeWidth={lit ? 2.5 : 1.5}
              className="gt-card"
            />
            <rect x={p.x} y={p.y + 8} width={4} height={H - 16} rx={2} fill={p.years ? "#6b5a4a" : "var(--color-rust)"} />
            <text x={p.x + 14} y={p.y + 22} fontSize={hindi ? 17 : 15.5} fontWeight={700} fill="#2b231c" lang={hindi ? "hi" : "en"}>
              {primary}
            </text>
            <text x={p.x + 14} y={p.y + 40} fontSize={14} fill="var(--color-umber)" lang={hindi ? "en" : "hi"}>
              {secondary}
            </text>
            {p.years ? (
              <text x={p.x + 14} y={p.y + 57} fontSize={13.5} fill="var(--color-umber)">
                {p.years}
              </text>
            ) : (
              <g fill="var(--color-rust)">
                {/* a small padlock: living relatives' details stay within the family */}
                <rect x={p.x + 14} y={p.y + 49} width={8} height={7} rx={1.5} />
                <path d={`M${p.x + 15.5} ${p.y + 49.5} v-2 a2.5 2.5 0 0 1 5 0 v2`} fill="none" stroke="var(--color-rust)" strokeWidth={1.4} />
                <text x={p.x + 27} y={p.y + 57} fontSize={13.5}>
                  {t("landing.archive.tree.living")}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
