import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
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
import { BrandMark } from "../../components/layout/AppShell";
import { LanguageSwitcher } from "../../components/layout/LanguageSwitcher";
import { nakshatras } from "../../lib/astrology/nakshatras";
import { rashis } from "../../lib/astrology/rashis";
import "../landing/heritage";
import { Reveal } from "../landing/Reveal";
import { FloatingDonate } from "../landing/FloatingDonate";
import { horaAppUrl } from "./hora";
import { JyotishHero } from "./JyotishHero";
import {
  GHOST_BTN,
  GLASS,
  GOLD_BTN,
  GOLD_FILL,
  Kicker,
  Lotus,
  MoonPhases,
  NightHeading,
  StarField,
  StarRule,
} from "./night";

/** The language picker, restyled for the dark header and footer. */
const DARK_SELECT =
  "[&_svg]:text-cream/70 [&_select]:border-cream/30 [&_select]:bg-night-900 [&_select]:text-cream";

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
    "nav",
    "hero.kicker",
    "hero.titleA",
    "hero.titleEm",
    "hero.lead",
    "hero.verse",
    "hero.verseMeaning",
    "hero.verseSource",
    "hero.card.title",
    "hero.card.date",
    "hero.card.time",
    "hero.card.place",
    "hero.card.calculate",
    "hero.card.note",
    "hero.explore",
    "hero.trust.private",
    "hero.trust.ephemeris",
    "hero.trust.parashara",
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
  const startTo = signedIn ? "/" : "/login";
  const startLabel = signedIn
    ? t("landing.cta.goToTrees")
    : t("landing.cta.start");
  const btnText = hindi
    ? "text-sm font-semibold"
    : "text-xs font-bold tracking-[0.16em] uppercase";
  const k = (key: string) => t(`jyotish.${key}`);
  const hora = horaAppUrl();

  return (
    <div className="heritage min-h-dvh overflow-x-hidden bg-night-950 font-sans text-cream">
      <a
        href="#main"
        className="sr-only-focusable absolute top-2 left-2 z-50 rounded bg-white px-3 py-2 font-sans text-sm font-medium text-cocoa"
      >
        {t("nav.skipToContent")}
      </a>
      <header className="sticky top-0 z-40 border-b border-star/15 bg-night-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="[&_*]:!text-cream">
            <BrandMark to="/" />
          </div>
          <div className="flex items-center gap-2 font-sans whitespace-nowrap sm:gap-3">
            <LanguageSwitcher className={`hidden sm:flex ${DARK_SELECT}`} />
            {!signedIn && (
              <Link
                to="/login"
                className="rounded px-3 py-2 text-sm font-semibold text-star hover:bg-cream/10"
              >
                {t("auth.login")}
              </Link>
            )}
            <Link
              to={startTo}
              className={`${GOLD_FILL} hidden items-center gap-2 px-4 py-2.5 ${hindi ? "text-sm font-semibold" : "text-xs font-semibold tracking-wide uppercase"} sm:inline-flex`}
            >
              {signedIn
                ? t("landing.cta.goToTrees")
                : t("landing.cta.startShort")}
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        <JyotishHero
          hora={hora}
          startTo={startTo}
          startLabel={startLabel}
          btnText={btnText}
        />

        {/* one continuous night sky behind every later section, starting at the hero's own colour */}
        <div className="bg-[linear-gradient(180deg,#060a22_0%,#0b1236_18%,#080d2c_45%,#0b1236_70%,#060a22_100%)]">
          {/* ---------------------------------------------------------------- date, time, place */}
          <section
            id="birth"
            aria-labelledby="birth-title"
            className="relative isolate scroll-mt-20 overflow-hidden bg-[radial-gradient(ellipse_closest-side_at_50%_45%,rgba(27,36,99,0.75),transparent)] px-4 py-24 sm:py-28"
          >
            <StarField seed={3} />
            <div className="mx-auto max-w-6xl">
              <Reveal className="mx-auto max-w-2xl text-center">
                <Kicker center>{k("birth.kicker")}</Kicker>
                <NightHeading
                  id="birth-title"
                  before={k("birth.titleA")}
                  accent={k("birth.titleEm")}
                  className="mt-6 text-4xl sm:text-5xl"
                />
                <p className="mt-5 text-lg leading-relaxed text-cream/75">
                  {k("birth.lead")}
                </p>
              </Reveal>
              <ol className="mt-14 grid gap-6 md:grid-cols-3">
                {JYOTISH_BIRTH.map(({ key, icon: I }, i) => (
                  <Reveal
                    as="li"
                    key={key}
                    delay={i * 140}
                    className={`${GLASS} flex flex-col p-7`}
                  >
                    <span className="grid size-12 place-items-center rounded-full border border-star/40 bg-star/10 text-star shadow-[0_0_24px_rgba(242,198,90,0.25)]">
                      <I className="size-6" aria-hidden />
                    </span>
                    <p
                      className="mt-5 font-garamond text-lg text-star italic"
                      lang="hi"
                    >
                      {k(`birth.items.${key}.label`)}
                    </p>
                    <h3 className="mt-1 font-heritage text-2xl font-bold">
                      {k(`birth.items.${key}.title`)}
                    </h3>
                    <p className="mt-3 flex-1 leading-relaxed text-cream/70">
                      {k(`birth.items.${key}.body`)}
                    </p>
                    <p className="mt-5 border-t border-star/15 pt-3 font-sans text-xs font-semibold text-star/90">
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
            className="relative isolate scroll-mt-20 overflow-hidden bg-[radial-gradient(ellipse_closest-side_at_22%_45%,rgba(21,29,82,0.9),transparent)] px-4 py-24 sm:py-28"
          >
            <StarField seed={7} />
            <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-12">
              <Reveal className="lg:col-span-5">
                <Kicker>{k("panchang.kicker")}</Kicker>
                <NightHeading
                  id="panchang-title"
                  before={k("panchang.titleA")}
                  accent={k("panchang.titleEm")}
                  className="mt-6 text-4xl sm:text-5xl"
                />
                <p className="mt-6 font-garamond text-lg leading-relaxed text-cream/80">
                  {k("panchang.lead")}
                </p>
                <MoonPhases className="mt-8 w-full max-w-sm" />
                <p className="mt-6 font-sans text-sm leading-relaxed text-cream/65">
                  {k("panchang.note")}
                </p>
              </Reveal>
              <dl className="grid gap-5 sm:grid-cols-2 lg:col-span-7">
                {JYOTISH_PANCHANG.map((p, i) => (
                  <Reveal
                    key={p}
                    delay={i * 100}
                    className={`${GLASS} p-5 ${i === JYOTISH_PANCHANG.length - 1 ? "sm:col-span-2" : ""}`}
                  >
                    <dt className="flex items-baseline gap-3">
                      <span
                        className="font-heritage text-3xl text-star/60"
                        aria-hidden
                      >
                        {["१", "२", "३", "४", "५"][i]}
                      </span>
                      <span className="font-heritage text-xl font-bold">
                        {k(`panchang.items.${p}.title`)}
                      </span>
                    </dt>
                    <dd className="mt-2 text-sm leading-relaxed text-cream/70">
                      {k(`panchang.items.${p}.body`)}
                    </dd>
                  </Reveal>
                ))}
              </dl>
            </div>
          </section>

          {/* ---------------------------------------------------------------- nakshatras + rashis */}
          <section
            id="nakshatras"
            aria-labelledby="nakshatras-title"
            className="relative isolate scroll-mt-20 overflow-hidden bg-[radial-gradient(ellipse_closest-side_at_70%_30%,rgba(27,36,99,0.8),transparent),radial-gradient(ellipse_closest-side_at_20%_80%,rgba(120,70,200,0.2),transparent)] px-4 py-24 sm:py-28"
          >
            <StarField seed={11} count={40} />
            <div className="mx-auto max-w-6xl">
              <Reveal className="mx-auto max-w-2xl text-center">
                <Kicker center>{k("nakshatras.kicker")}</Kicker>
                <NightHeading
                  id="nakshatras-title"
                  before={k("nakshatras.titleA")}
                  accent={k("nakshatras.titleEm")}
                  className="mt-6 text-4xl sm:text-5xl"
                />
                <p className="mt-5 text-lg leading-relaxed text-cream/75">
                  {k("nakshatras.lead")}
                </p>
              </Reveal>
              <ol
                aria-label={k("nakshatras.listLabel")}
                className="mt-14 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
              >
                {nakshatras.map((n) => (
                  <li
                    key={n.id}
                    className="flex items-baseline gap-3 rounded-lg border border-star/10 bg-night-950/50 px-4 py-3 transition-colors hover:border-star/40"
                  >
                    <span className="w-6 shrink-0 text-right font-heritage text-sm text-star/70">
                      {n.id}
                    </span>
                    <span className="min-w-0">
                      <span
                        className="block font-heritage text-base text-cream"
                        lang={hindi ? "hi" : undefined}
                      >
                        {hindi ? n.nameHindi : n.name}
                      </span>
                      <span
                        className="block text-xs text-cream/60"
                        lang={hindi ? undefined : "hi"}
                      >
                        {hindi ? n.name : n.nameHindi}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="mx-auto mt-6 max-w-2xl text-center font-garamond text-lg text-cream/75 italic">
                {k("nakshatras.naming")}
              </p>

              <div className="mt-20">
                <StarRule />
              </div>
              <Reveal className="mx-auto mt-10 max-w-2xl text-center">
                <NightHeading
                  as="h3"
                  before={k("rashis.titleA")}
                  accent={k("rashis.titleEm")}
                  className="text-3xl sm:text-4xl"
                />
                <p className="mt-4 leading-relaxed text-cream/75">
                  {k("rashis.lead")}
                </p>
              </Reveal>
              <ol
                aria-label={k("rashis.listLabel")}
                className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6"
              >
                {rashis.map((r) => (
                  <li
                    key={r.id}
                    className="rounded-xl border border-star/30 bg-gradient-to-b from-night-800/80 to-night-950/80 px-3 py-5 text-center shadow-[inset_0_1px_0_rgba(242,198,90,0.15)]"
                  >
                    <span
                      className="block font-heritage text-2xl text-star [text-shadow:0_0_16px_rgba(242,198,90,0.35)]"
                      lang="hi"
                    >
                      {r.nameHindi}
                    </span>
                    <span className="mt-1 block text-sm text-cream">
                      {r.name}
                    </span>
                    <span className="block text-xs text-cream/55">
                      {r.nameEnglish}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* ---------------------------------------------------------------- Hora, the companion app */}
          <section
            id="hora"
            aria-labelledby="hora-title"
            className="relative isolate scroll-mt-20 overflow-hidden bg-[radial-gradient(ellipse_closest-side_at_25%_40%,rgba(27,36,99,0.75),transparent)] px-4 py-24 sm:py-28"
          >
            <StarField seed={17} />
            <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-12">
              <Reveal className="lg:col-span-5">
                <Kicker>{k("hora.kicker")}</Kicker>
                <NightHeading
                  id="hora-title"
                  before={k("hora.titleA")}
                  accent={k("hora.titleEm")}
                  className="mt-6 text-4xl sm:text-5xl"
                />
                <p className="mt-6 font-garamond text-lg leading-relaxed text-cream/80">
                  {k("hora.lead")}
                </p>
                <div className="mt-8 font-sans">
                  {hora ? (
                    <a
                      href={hora}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${GOLD_BTN} px-7 py-3.5 ${btnText}`}
                    >
                      {k("hora.open")}
                      <ArrowUpRight className="size-4" aria-hidden />
                      <span className="sr-only">({k("hora.newTab")})</span>
                    </a>
                  ) : (
                    <p
                      className="inline-flex items-center gap-2 rounded-lg border border-dashed border-star/40 px-6 py-3 text-sm font-semibold text-star"
                      role="status"
                    >
                      {k("hora.comingSoon")}
                    </p>
                  )}
                </div>
                <p className="mt-6 text-sm leading-relaxed text-cream/65">
                  {k("hora.privacy")}
                </p>
              </Reveal>
              <ul
                aria-label={k("hora.listLabel")}
                className="grid gap-5 sm:grid-cols-2 lg:col-span-7"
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
                    <h3 className="mt-4 font-heritage text-lg font-bold">
                      {k(`hora.items.${key}.title`)}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-cream/70">
                      {k(`hora.items.${key}.body`)}
                    </p>
                  </Reveal>
                ))}
              </ul>
            </div>
          </section>

          {/* ---------------------------------------------------------------- how Vanshavali keeps it */}
          <section
            id="keeping"
            aria-labelledby="keeping-title"
            className="relative isolate scroll-mt-20 overflow-hidden bg-[radial-gradient(ellipse_closest-side_at_80%_60%,rgba(40,160,170,0.14),transparent)] px-4 py-24 sm:py-28"
          >
            <StarField seed={23} />
            <div className="mx-auto max-w-6xl">
              <Reveal className="max-w-2xl">
                <Kicker>{k("keeping.kicker")}</Kicker>
                <NightHeading
                  id="keeping-title"
                  before={k("keeping.titleA")}
                  accent={k("keeping.titleEm")}
                  className="mt-6 text-4xl sm:text-5xl"
                />
                <p className="mt-5 text-lg leading-relaxed text-cream/75">
                  {k("keeping.lead")}
                </p>
              </Reveal>
              <ul className="mt-12 grid gap-6 md:grid-cols-2">
                {JYOTISH_KEEPING.map(({ key, icon: I }, i) => (
                  <Reveal
                    as="li"
                    key={key}
                    delay={(i % 2) * 140}
                    className={`${GLASS} flex gap-5 p-7`}
                  >
                    <I className="mt-1 size-6 shrink-0 text-star" aria-hidden />
                    <div>
                      <h3 className="font-heritage text-xl font-bold">
                        {k(`keeping.items.${key}.title`)}
                      </h3>
                      <p className="mt-2 leading-relaxed text-cream/70">
                        {k(`keeping.items.${key}.body`)}
                      </p>
                    </div>
                  </Reveal>
                ))}
              </ul>
              <p className="mt-10 flex items-start gap-3 rounded-r-lg border-l-2 border-star/60 bg-night-950/40 py-3 pr-4 pl-5 font-sans text-sm leading-relaxed text-cream/75">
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
            className="relative isolate overflow-hidden bg-night-950 bg-[radial-gradient(ellipse_at_50%_120%,rgba(120,70,200,0.45),transparent_60%),radial-gradient(ellipse_at_20%_110%,rgba(40,160,170,0.25),transparent_50%)] px-4 pt-24 pb-36 text-center sm:pt-28"
          >
            <StarField seed={31} count={36} />
            <Reveal className="mx-auto max-w-2xl">
              <h2
                id="jyotish-join-title"
                className="font-heritage text-4xl leading-[1.08] font-bold sm:text-5xl"
              >
                {k("join.titleA")}
                <em className="mt-1 block font-normal text-star italic">
                  {k("join.titleEm")}
                </em>
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-cream/80">
                {k("join.lead")}
              </p>
              <div className="mt-9 flex flex-col justify-center gap-3 font-sans sm:flex-row">
                <Link
                  to={startTo}
                  className={`${GOLD_BTN} px-7 py-3.5 ${btnText}`}
                >
                  {startLabel}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
                <Link
                  to="/about"
                  className={`${GHOST_BTN} px-7 py-3.5 ${btnText}`}
                >
                  {k("join.about")}
                </Link>
              </div>
            </Reveal>
            <Lotus className="pointer-events-none absolute bottom-6 left-1/2 w-32 -translate-x-1/2 text-star/80" />
          </section>
        </div>
      </main>

      <FloatingDonate to="/about#support" tone="gold" />

      <footer className="border-t border-star/15 bg-night-950 px-4 pt-8 pb-24 font-sans text-xs text-cream/70 sm:pb-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 sm:flex-row">
          <div className="[&_*]:!text-cream">
            <BrandMark to="/" />
          </div>
          <nav
            aria-label={k("nav")}
            className="flex flex-wrap items-center gap-x-5 gap-y-2"
          >
            <Link to="/about" className="hover:text-star">
              {k("join.about")}
            </Link>
            <Link to="/privacy" className="hover:text-star">
              {t("landing.footer.privacy")}
            </Link>
            <LanguageSwitcher className={`sm:hidden ${DARK_SELECT}`} />
          </nav>
          <p className="text-star/80" lang="sa">
            ॥ परंपरा एवं श्रद्धा ॥
          </p>
        </div>
      </footer>
    </div>
  );
}
