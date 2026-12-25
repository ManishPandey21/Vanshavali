import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  Clock,
  EyeOff,
  FileText,
  GitCompare,
  HeartHandshake,
  LayoutGrid,
  MapPin,
  Moon,
  ScrollText,
  Sigma,
  Timer,
  Hourglass,
  type LucideIcon,
} from "lucide-react";
import { useMe } from "../../api/hooks/auth";
import { nakshatras } from "../../lib/astrology/nakshatras";
import { rashis } from "../../lib/astrology/rashis";
import { Reveal } from "../landing/Reveal";
import { horaAppUrl } from "./hora";
import { JyotishHero } from "./JyotishHero";
import { PublicChrome } from "./PublicChrome";
import { ON_DARK, ON_DARK_OUTLINE } from "./buttons";
import {
  GLASS,
  Kicker,
  Lotus,
  MoonPhases,
  NightHeading,
  StarField,
  StarRule,
} from "./night";

/**
 * Public Jyotish guide ("/jyotish", linked from the landing page). Static copy only: it reads no
 * family data. Every statement about the app must stay true of the code — the platform keeps
 * astrology details as the family records them and does not cast charts, predict or match
 * (backend/app/modules/astrology); those are done in Hora (Jyotish Kundali), a separate companion
 * app linked through VITE_HORA_URL (see ./hora.ts), and the Hora section describes only what that
 * app does (github.com/ManishPandey21/Hora README); astrology is visible to tree admins by default
 * (docs/security/privacy-model.md); conflicting birth details are kept and flagged, never merged.
 * The nakshatra and rashi lists are the fixed astronomical lists the astrology tab uses (ADR-0026).
 */

export const JYOTISH_BIRTH = [
  { key: "date", icon: CalendarDays },
  { key: "time", icon: Clock },
  { key: "place", icon: MapPin },
] as const satisfies readonly { key: string; icon: LucideIcon }[];

export const JYOTISH_PANCHANG = [
  "tithi",
  "vara",
  "nakshatra",
  "yoga",
  "karana",
] as const;

export const JYOTISH_HORA = [
  { key: "charts", icon: LayoutGrid },
  { key: "dasha", icon: Hourglass },
  { key: "strength", icon: Sigma },
  { key: "rectify", icon: Timer },
  { key: "matching", icon: HeartHandshake },
  { key: "report", icon: ScrollText },
] as const satisfies readonly { key: string; icon: LucideIcon }[];

export const JYOTISH_KEEPING = [
  { key: "asKnown", icon: Clock },
  { key: "source", icon: FileText },
  { key: "conflicts", icon: GitCompare },
  { key: "private", icon: EyeOff },
] as const satisfies readonly { key: string; icon: LucideIcon }[];

/** Every translation key the page reads, for the locale completeness test. */
export function jyotishKeys(): string[] {
  const keys = [
    "hero.kicker",
    "hero.titleA",
    "hero.titleEm",
    "hero.lead",
    "hero.verse",
    "hero.verseMeaning",
    "hero.verseSource",
    "hero.explore",
    "hora.kicker",
    "hora.titleA",
    "hora.titleEm",
    "hora.lead",
    "hora.listLabel",
    "hora.open",
    "hora.newTab",
    "hora.comingSoon",
    "hora.privacy",
    "birth.kicker",
    "birth.titleA",
    "birth.titleEm",
    "birth.lead",
    "panchang.kicker",
    "panchang.titleA",
    "panchang.titleEm",
    "panchang.lead",
    "panchang.note",
    "nakshatras.kicker",
    "nakshatras.titleA",
    "nakshatras.titleEm",
    "nakshatras.lead",
    "nakshatras.listLabel",
    "nakshatras.naming",
    "rashis.titleA",
    "rashis.titleEm",
    "rashis.lead",
    "rashis.listLabel",
    "keeping.kicker",
    "keeping.titleA",
    "keeping.titleEm",
    "keeping.lead",
    "keeping.disclaimer",
    "join.titleA",
    "join.titleEm",
    "join.lead",
    "join.about",
  ];
  for (const b of JYOTISH_BIRTH)
    keys.push(
      `birth.items.${b.key}.label`,
      `birth.items.${b.key}.title`,
      `birth.items.${b.key}.body`,
      `birth.items.${b.key}.inApp`,
    );
  for (const p of JYOTISH_PANCHANG)
    keys.push(`panchang.items.${p}.title`, `panchang.items.${p}.body`);
  for (const h of JYOTISH_HORA)
    keys.push(`hora.items.${h.key}.title`, `hora.items.${h.key}.body`);
  for (const k of JYOTISH_KEEPING)
    keys.push(`keeping.items.${k.key}.title`, `keeping.items.${k.key}.body`);
  return keys.map((k) => `jyotish.${k}`);
}

export function JyotishPage() {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const signedIn = !!me.data;
  const hindi = i18n.language.startsWith("hi");
  const startTo = signedIn ? "/" : "/register";
  const startLabel = signedIn
    ? t("landing.cta.goToTrees")
    : t("landing.cta.start");
  const k = (key: string) => t(`jyotish.${key}`);
  const hora = horaAppUrl();

  return (
    <PublicChrome>
      <main id="main" tabIndex={-1} className="bg-night-950 text-cream">
        <JyotishHero hora={hora} startTo={startTo} startLabel={startLabel} />

        {/* one continuous night sky behind every later section, starting at the hero's own colour */}
        <div className="bg-[linear-gradient(180deg,#060a22_0%,#0b1236_18%,#080d2c_45%,#0b1236_70%,#060a22_100%)]">
          {/* ---------------------------------------------------------------- date, time, place */}
          <section
            id="birth"
            aria-labelledby="birth-title"
            className="relative isolate scroll-mt-20 overflow-hidden bg-[radial-gradient(ellipse_closest-side_at_50%_45%,rgba(27,36,99,0.75),transparent)] px-4 py-12 sm:py-20"
          >
            <StarField seed={3} />
            <div className="mx-auto max-w-6xl">
              <Reveal className="mx-auto max-w-2xl text-center">
                <Kicker center>{k("birth.kicker")}</Kicker>
                <NightHeading
                  id="birth-title"
                  before={k("birth.titleA")}
                  accent={k("birth.titleEm")}
                  className="mt-3 text-3xl sm:text-[2.6rem]"
                />
                <p className="mt-5 text-lg leading-relaxed text-cream/90">
                  {k("birth.lead")}
                </p>
              </Reveal>
              <ol className="mt-8 grid gap-4 sm:mt-12 md:grid-cols-3 md:gap-6">
                {JYOTISH_BIRTH.map(({ key, icon: I }, i) => (
                  <Reveal
                    as="li"
                    key={key}
                    delay={i * 140}
                    className={`${GLASS} flex flex-col p-5 sm:p-7`}
                  >
                    <span className="grid size-12 place-items-center rounded-full border border-star/40 bg-star/10 text-star shadow-[0_0_24px_rgba(242,198,90,0.25)]">
                      <I className="size-6" aria-hidden />
                    </span>
                    <p
                      className="mt-5 text-base text-star"
                      lang="hi"
                    >
                      {k(`birth.items.${key}.label`)}
                    </p>
                    <h3 className="mt-1 font-display text-2xl font-bold">
                      {k(`birth.items.${key}.title`)}
                    </h3>
                    <p className="mt-3 flex-1 leading-relaxed text-cream/90">
                      {k(`birth.items.${key}.body`)}
                    </p>
                    <p className="mt-5 border-t border-star/15 pt-3 font-sans text-sm font-semibold text-star">
                      {k(`birth.items.${key}.inApp`)}
                    </p>
                  </Reveal>
                ))}
              </ol>
            </div>
          </section>

          {/* ---------------------------------------------------------------- panchang */}
          <section
            id="panchang"
            aria-labelledby="panchang-title"
            className="relative isolate scroll-mt-20 overflow-hidden bg-[radial-gradient(ellipse_closest-side_at_22%_45%,rgba(21,29,82,0.9),transparent)] px-4 py-12 sm:py-20"
          >
            <StarField seed={7} />
            <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-12">
              <Reveal className="lg:col-span-5">
                <Kicker>{k("panchang.kicker")}</Kicker>
                <NightHeading
                  id="panchang-title"
                  before={k("panchang.titleA")}
                  accent={k("panchang.titleEm")}
                  className="mt-3 text-3xl sm:text-[2.6rem]"
                />
                <p className="mt-6 font-sans text-lg leading-relaxed text-cream/90">
                  {k("panchang.lead")}
                </p>
                <MoonPhases className="mt-8 w-full max-w-sm" />
                <p className="mt-6 font-sans text-sm leading-relaxed text-cream/90">
                  {k("panchang.note")}
                </p>
              </Reveal>
              <Fold label={t("pub.jyotish.showPanchang")} center={false} className="lg:col-span-7">
              <dl className="grid gap-5 sm:grid-cols-2 mt-6">
                {JYOTISH_PANCHANG.map((p, i) => (
                  <Reveal
                    key={p}
                    delay={i * 100}
                    className={`${GLASS} p-5 ${i === JYOTISH_PANCHANG.length - 1 ? "sm:col-span-2" : ""}`}
                  >
                    <dt className="flex items-baseline gap-3">
                      <span
                        className="font-display text-3xl text-star"
                        aria-hidden
                      >
                        {["१", "२", "३", "४", "५"][i]}
                      </span>
                      <span className="font-display text-xl font-bold">
                        {k(`panchang.items.${p}.title`)}
                      </span>
                    </dt>
                    <dd className="mt-2 text-base leading-relaxed text-cream/90">
                      {k(`panchang.items.${p}.body`)}
                    </dd>
                  </Reveal>
                ))}
              </dl>
              </Fold>
            </div>
          </section>

          {/* ---------------------------------------------------------------- nakshatras + rashis */}
          <section
            id="nakshatras"
            aria-labelledby="nakshatras-title"
            className="relative isolate scroll-mt-20 overflow-hidden bg-[radial-gradient(ellipse_closest-side_at_70%_30%,rgba(27,36,99,0.8),transparent),radial-gradient(ellipse_closest-side_at_20%_80%,rgba(120,70,200,0.2),transparent)] px-4 py-12 sm:py-20"
          >
            <StarField seed={11} count={40} />
            <div className="mx-auto max-w-6xl">
              <Reveal className="mx-auto max-w-2xl text-center">
                <Kicker center>{k("nakshatras.kicker")}</Kicker>
                <NightHeading
                  id="nakshatras-title"
                  before={k("nakshatras.titleA")}
                  accent={k("nakshatras.titleEm")}
                  className="mt-3 text-3xl sm:text-[2.6rem]"
                />
                <p className="mt-5 text-lg leading-relaxed text-cream/90">
                  {k("nakshatras.lead")}
                </p>
              </Reveal>
              <Fold label={t("pub.jyotish.showNakshatras")}>
              <ol
                aria-label={k("nakshatras.listLabel")}
                className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
              >
                {nakshatras.map((n) => (
                  <li
                    key={n.id}
                    className="flex items-baseline gap-3 rounded-lg border border-star/10 bg-night-950/50 px-4 py-3 transition-colors hover:border-star/40"
                  >
                    <span className="w-6 shrink-0 text-right font-display text-sm text-star">
                      {n.id}
                    </span>
                    <span className="min-w-0">
                      <span
                        className="block font-display text-base text-cream"
                        lang={hindi ? "hi" : undefined}
                      >
                        {hindi ? n.nameHindi : n.name}
                      </span>
                      <span
                        className="block text-xs text-cream/90"
                        lang={hindi ? undefined : "hi"}
                      >
                        {hindi ? n.name : n.nameHindi}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              </Fold>
              <p className="mx-auto mt-6 max-w-2xl text-center text-base text-cream/90">
                {k("nakshatras.naming")}
              </p>

              <div className="mt-12">
                <StarRule />
              </div>
              <Reveal className="mx-auto mt-8 max-w-2xl text-center">
                <NightHeading
                  as="h3"
                  before={k("rashis.titleA")}
                  accent={k("rashis.titleEm")}
                  className="text-2xl sm:text-3xl"
                />
                <p className="mt-4 leading-relaxed text-cream/90">
                  {k("rashis.lead")}
                </p>
              </Reveal>
              <Fold label={t("pub.jyotish.showRashis")}>
              <ol
                aria-label={k("rashis.listLabel")}
                className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6"
              >
                {rashis.map((r) => (
                  <li
                    key={r.id}
                    className="rounded-xl border border-star/30 bg-gradient-to-b from-night-800/80 to-night-950/80 px-3 py-4 text-center shadow-[inset_0_1px_0_rgba(242,198,90,0.15)]"
                  >
                    <span
                      className="block font-display text-2xl text-star"
                      lang="hi"
                    >
                      {r.nameHindi}
                    </span>
                    <span className="mt-1 block text-sm text-cream">
                      {r.name}
                    </span>
                    <span className="block text-xs text-cream/90">
                      {r.nameEnglish}
                    </span>
                  </li>
                ))}
              </ol>
              </Fold>
            </div>
          </section>

          {/* ---------------------------------------------------------------- Hora, the companion app */}
          <section
            id="hora"
            aria-labelledby="hora-title"
            className="relative isolate scroll-mt-20 overflow-hidden bg-[radial-gradient(ellipse_closest-side_at_25%_40%,rgba(27,36,99,0.75),transparent)] px-4 py-12 sm:py-20"
          >
            <StarField seed={17} />
            <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-12">
              <Reveal className="lg:col-span-5">
                <Kicker>{k("hora.kicker")}</Kicker>
                <NightHeading
                  id="hora-title"
                  before={k("hora.titleA")}
                  accent={k("hora.titleEm")}
                  className="mt-3 text-3xl sm:text-[2.6rem]"
                />
                <p className="mt-6 font-sans text-lg leading-relaxed text-cream/90">
                  {k("hora.lead")}
                </p>
                <div className="mt-8 font-sans">
                  {hora ? (
                    <a
                      href={hora}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={ON_DARK}
                    >
                      {k("hora.open")}
                      <ArrowUpRight className="size-4" aria-hidden />
                      <span className="sr-only">({k("hora.newTab")})</span>
                    </a>
                  ) : (
                    <p
                      className="text-lg font-semibold text-star"
                      role="status"
                    >
                      {k("hora.comingSoon")}
                    </p>
                  )}
                </div>
                <p className="mt-6 text-sm leading-relaxed text-cream/90">
                  {k("hora.privacy")}
                </p>
              </Reveal>
              <Fold label={t("pub.jyotish.showHora")} center={false} className="lg:col-span-7">
              <ul
                aria-label={k("hora.listLabel")}
                className="mt-6 grid gap-4 sm:grid-cols-2"
              >
                {JYOTISH_HORA.map(({ key, icon: I }, i) => (
                  <Reveal
                    as="li"
                    key={key}
                    delay={(i % 2) * 120}
                    className={`${GLASS} p-6`}
                  >
                    <span className="grid size-10 place-items-center rounded-full border border-star/40 bg-star/10 text-star">
                      <I className="size-5" aria-hidden />
                    </span>
                    <h3 className="mt-4 font-display text-lg font-bold">
                      {k(`hora.items.${key}.title`)}
                    </h3>
                    <p className="mt-2 text-base leading-relaxed text-cream/90">
                      {k(`hora.items.${key}.body`)}
                    </p>
                  </Reveal>
                ))}
              </ul>
              </Fold>
            </div>
          </section>

          {/* ---------------------------------------------------------------- how Vanshavali keeps it */}
          <section
            id="keeping"
            aria-labelledby="keeping-title"
            className="relative isolate scroll-mt-20 overflow-hidden bg-[radial-gradient(ellipse_closest-side_at_80%_60%,rgba(40,160,170,0.14),transparent)] px-4 py-12 sm:py-20"
          >
            <StarField seed={23} />
            <div className="mx-auto max-w-6xl">
              <Reveal className="max-w-2xl">
                <Kicker>{k("keeping.kicker")}</Kicker>
                <NightHeading
                  id="keeping-title"
                  before={k("keeping.titleA")}
                  accent={k("keeping.titleEm")}
                  className="mt-3 text-3xl sm:text-[2.6rem]"
                />
                <p className="mt-5 text-lg leading-relaxed text-cream/90">
                  {k("keeping.lead")}
                </p>
              </Reveal>
              <ul className="mt-8 grid gap-4 md:grid-cols-2 md:gap-6">
                {JYOTISH_KEEPING.map(({ key, icon: I }, i) => (
                  <Reveal
                    as="li"
                    key={key}
                    delay={(i % 2) * 140}
                    className={`${GLASS} flex gap-4 p-5 sm:p-7`}
                  >
                    <I className="mt-1 size-6 shrink-0 text-star" aria-hidden />
                    <div>
                      <h3 className="font-display text-xl font-bold">
                        {k(`keeping.items.${key}.title`)}
                      </h3>
                      <p className="mt-2 leading-relaxed text-cream/90">
                        {k(`keeping.items.${key}.body`)}
                      </p>
                    </div>
                  </Reveal>
                ))}
              </ul>
              <p className="mt-10 flex max-w-3xl items-start gap-3 rounded-xl bg-night-950/60 p-4 text-base leading-relaxed text-cream/90">
                <Moon
                  className="mt-0.5 size-4 shrink-0 text-star"
                  aria-hidden
                />
                {k("keeping.disclaimer")}
              </p>
            </div>
          </section>

          {/* ---------------------------------------------------------------- join */}
          <section
            aria-labelledby="jyotish-join-title"
            className="relative isolate overflow-hidden bg-night-950 bg-[radial-gradient(ellipse_at_50%_120%,rgba(120,70,200,0.45),transparent_60%),radial-gradient(ellipse_at_20%_110%,rgba(40,160,170,0.25),transparent_50%)] px-4 pt-14 pb-32 text-center sm:pt-20"
          >
            <StarField seed={31} count={36} />
            <Reveal className="mx-auto max-w-2xl">
              <h2
                id="jyotish-join-title"
                className="font-display text-3xl leading-[1.2] font-bold sm:text-[2.6rem]"
              >
                {k("join.titleA")}
                <span className="mt-1 block text-star">{k("join.titleEm")}</span>
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-cream/90">
                {k("join.lead")}
              </p>
              <div className="mt-9 flex flex-col justify-center gap-3 font-sans sm:flex-row">
                <Link
                  to={startTo}
                  className={ON_DARK}
                >
                  {startLabel}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link
                  to="/about"
                  className={ON_DARK_OUTLINE}
                >
                  {k("join.about")}
                </Link>
              </div>
            </Reveal>
            <Lotus className="pointer-events-none absolute bottom-6 left-1/2 w-32 -translate-x-1/2 text-star/80" />
          </section>
        </div>
      </main>
    </PublicChrome>
  );
}

/** Long reference lists start folded on a phone, where they made the page fifteen screens long, and open elsewhere. */
function Fold({ label, center = true, className = "mt-8", children }: { label: string; center?: boolean; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(() => typeof window.matchMedia !== "function" || !window.matchMedia("(max-width: 639px)").matches);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className={`group ${className}`}>
      <summary className={`${ON_DARK_OUTLINE} flex! w-full max-w-sm cursor-pointer ${center ? "mx-auto" : ""} list-none [&::-webkit-details-marker]:hidden`}>
        {label}
        <ChevronDown className="size-5 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      {children}
    </details>
  );
}
