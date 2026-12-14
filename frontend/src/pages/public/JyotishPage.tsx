import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, ArrowUpRight, CalendarDays, Clock, EyeOff, FileText, GitCompare, HeartHandshake, LayoutGrid, MapPin, Moon, ScrollText, Sigma, Timer, Hourglass, type LucideIcon } from "lucide-react";
import { useMe } from "../../api/hooks/auth";
import { BrandMark } from "../../components/layout/AppShell";
import { LanguageSwitcher } from "../../components/layout/LanguageSwitcher";
import { nakshatras } from "../../lib/astrology/nakshatras";
import { rashis } from "../../lib/astrology/rashis";
import { AccentHeading, Eyebrow } from "../landing/heritage";
import { Reveal } from "../landing/Reveal";
import { FloatingDonate } from "../landing/FloatingDonate";
import { horaAppUrl } from "./hora";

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

export const JYOTISH_PANCHANG = ["tithi", "vara", "nakshatra", "yoga", "karana"] as const;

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
    "hero.hora",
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
  for (const b of JYOTISH_BIRTH) keys.push(`birth.items.${b.key}.label`, `birth.items.${b.key}.title`, `birth.items.${b.key}.body`, `birth.items.${b.key}.inApp`);
  for (const p of JYOTISH_PANCHANG) keys.push(`panchang.items.${p}.title`, `panchang.items.${p}.body`);
  for (const h of JYOTISH_HORA) keys.push(`hora.items.${h.key}.title`, `hora.items.${h.key}.body`);
  for (const k of JYOTISH_KEEPING) keys.push(`keeping.items.${k.key}.title`, `keeping.items.${k.key}.body`);
  return keys.map((k) => `jyotish.${k}`);
}

export function JyotishPage() {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const signedIn = !!me.data;
  const hindi = i18n.language.startsWith("hi");
  const startTo = signedIn ? "/" : "/login";
  const startLabel = signedIn ? t("landing.cta.goToTrees") : t("landing.cta.start");
  const btnText = hindi ? "text-sm font-semibold" : "text-xs font-bold tracking-[0.16em] uppercase";
  const k = (key: string) => t(`jyotish.${key}`);
  const hora = horaAppUrl();

  return (
    <div className="heritage min-h-dvh overflow-x-hidden bg-cream font-sans text-cocoa">
      <a href="#main" className="sr-only-focusable absolute top-2 left-2 z-50 rounded bg-white px-3 py-2 font-sans text-sm font-medium">
        {t("nav.skipToContent")}
      </a>
      <header className="sticky top-0 z-40 border-b border-cocoa/10 bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <BrandMark to="/" />
          <div className="flex items-center gap-2 font-sans whitespace-nowrap sm:gap-3">
            <LanguageSwitcher className="hidden sm:flex" />
            {!signedIn && (
              <Link to="/login" className="rounded px-3 py-2 text-sm font-semibold text-rust hover:bg-sand">
                {t("auth.login")}
              </Link>
            )}
            <Link
              to={startTo}
              className={`hidden items-center gap-2 bg-cocoa px-4 py-2.5 text-cream hover:bg-cocoa-soft ${hindi ? "text-sm font-semibold" : "text-xs font-semibold tracking-wide uppercase"} sm:inline-flex`}
            >
              {signedIn ? t("landing.cta.goToTrees") : t("landing.cta.startShort")}
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* ---------------------------------------------------------------- hero */}
        <section aria-labelledby="jyotish-title" className="relative isolate overflow-hidden bg-cocoa px-4 py-20 text-cream sm:py-28">
          <StarField />
          <div className="mx-auto max-w-3xl text-center">
            <Eyebrow tone="gold" center>
              {k("hero.kicker")}
            </Eyebrow>
            <h1 id="jyotish-title" className={`mt-6 font-heritage text-5xl font-bold text-balance sm:text-6xl ${hindi ? "leading-[1.3]" : "leading-[1.05]"}`}>
              {k("hero.titleA")} <em className="font-normal text-gold italic">{k("hero.titleEm")}</em>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-cream/85 sm:text-xl">{k("hero.lead")}</p>
            <p className="mt-8 font-sans">
              <a href="#hora" className={`inline-flex items-center justify-center gap-2 border border-gold/60 px-6 py-3 ${btnText} text-gold hover:bg-gold/10`}>
                {k("hero.hora")}
                <ArrowRight className="size-4" aria-hidden />
              </a>
            </p>
            <blockquote className="mx-auto mt-10 max-w-xl border-y border-gold/30 py-5">
              <p className="font-heritage text-2xl text-gold" lang="sa">
                {k("hero.verse")}
              </p>
              <p className="mt-2 font-garamond text-lg text-cream/80 italic">“{k("hero.verseMeaning")}”</p>
              <footer className="mt-1 font-sans text-xs text-cream/60">— {k("hero.verseSource")}</footer>
            </blockquote>
          </div>
        </section>

        {/* ---------------------------------------------------------------- date, time, place */}
        <section id="birth" aria-labelledby="birth-title" className="scroll-mt-20 px-4 py-24 sm:py-28">
          <div className="mx-auto max-w-6xl">
            <Reveal className="mx-auto max-w-2xl text-center">
              <Eyebrow center>{k("birth.kicker")}</Eyebrow>
              <AccentHeading id="birth-title" before={k("birth.titleA")} accent={k("birth.titleEm")} className="mt-5 text-4xl sm:text-5xl" />
              <p className="mt-5 text-lg leading-relaxed text-umber">{k("birth.lead")}</p>
            </Reveal>
            <ol className="mt-14 grid gap-6 md:grid-cols-3">
              {JYOTISH_BIRTH.map(({ key, icon: I }, i) => (
                <Reveal as="li" key={key} delay={i * 140} className="flex flex-col border border-cocoa/10 bg-white/50 p-7 shadow-sm">
                  <span className="grid size-12 place-items-center rounded-full bg-rust/10 text-rust">
                    <I className="size-6" aria-hidden />
                  </span>
                  <p className="mt-5 font-garamond text-lg text-rust italic" lang="hi">
                    {k(`birth.items.${key}.label`)}
                  </p>
                  <h3 className="mt-1 font-heritage text-2xl font-bold">{k(`birth.items.${key}.title`)}</h3>
                  <p className="mt-3 flex-1 leading-relaxed text-umber">{k(`birth.items.${key}.body`)}</p>
                  <p className="mt-5 border-t border-cocoa/10 pt-3 font-sans text-xs font-semibold text-rust">{k(`birth.items.${key}.inApp`)}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------------------------------------------------------------- panchang */}
        <section id="panchang" aria-labelledby="panchang-title" className="scroll-mt-20 bg-sand px-4 py-24 sm:py-28">
          <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-12">
            <Reveal className="lg:col-span-5">
              <Eyebrow>{k("panchang.kicker")}</Eyebrow>
              <AccentHeading id="panchang-title" before={k("panchang.titleA")} accent={k("panchang.titleEm")} className="mt-5 text-4xl sm:text-5xl" />
              <p className="mt-6 font-garamond text-lg leading-relaxed text-umber">{k("panchang.lead")}</p>
              <p className="mt-4 font-sans text-sm leading-relaxed text-umber">{k("panchang.note")}</p>
            </Reveal>
            <dl className="grid gap-6 sm:grid-cols-2 lg:col-span-7">
              {JYOTISH_PANCHANG.map((p, i) => (
                <Reveal key={p} delay={i * 100} className={`border-t border-cocoa/15 pt-4 ${i === JYOTISH_PANCHANG.length - 1 ? "sm:col-span-2" : ""}`}>
                  <dt className="flex items-baseline gap-3">
                    <span className="font-heritage text-3xl text-rust/40" aria-hidden>
                      {["१", "२", "३", "४", "५"][i]}
                    </span>
                    <span className="font-heritage text-xl font-bold">{k(`panchang.items.${p}.title`)}</span>
                  </dt>
                  <dd className="mt-2 text-sm leading-relaxed text-umber">{k(`panchang.items.${p}.body`)}</dd>
                </Reveal>
              ))}
            </dl>
          </div>
        </section>

        {/* ---------------------------------------------------------------- nakshatras + rashis */}
        <section id="nakshatras" aria-labelledby="nakshatras-title" className="scroll-mt-20 bg-cocoa px-4 py-24 text-cream sm:py-28">
          <div className="mx-auto max-w-6xl">
            <Reveal className="mx-auto max-w-2xl text-center">
              <Eyebrow tone="gold" center>
                {k("nakshatras.kicker")}
              </Eyebrow>
              <AccentHeading id="nakshatras-title" before={k("nakshatras.titleA")} accent={k("nakshatras.titleEm")} tone="gold" className="mt-5 text-4xl sm:text-5xl" />
              <p className="mt-5 text-lg leading-relaxed text-cream/75">{k("nakshatras.lead")}</p>
            </Reveal>
            <ol aria-label={k("nakshatras.listLabel")} className="mt-14 grid grid-cols-2 border-t border-l border-cream/10 sm:grid-cols-3 lg:grid-cols-5">
              {nakshatras.map((n) => (
                <li key={n.id} className="flex items-baseline gap-3 border-r border-b border-cream/10 px-4 py-3">
                  <span className="w-6 shrink-0 text-right font-heritage text-sm text-gold/60">{n.id}</span>
                  <span className="min-w-0">
                    <span className="block font-heritage text-base text-cream" lang={hindi ? "hi" : undefined}>
                      {hindi ? n.nameHindi : n.name}
                    </span>
                    <span className="block text-xs text-cream/60" lang={hindi ? undefined : "hi"}>
                      {hindi ? n.name : n.nameHindi}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="mx-auto mt-6 max-w-2xl text-center font-garamond text-lg text-cream/75 italic">{k("nakshatras.naming")}</p>

            <Reveal className="mx-auto mt-20 max-w-2xl text-center">
              <AccentHeading as="h3" before={k("rashis.titleA")} accent={k("rashis.titleEm")} tone="gold" className="text-3xl sm:text-4xl" />
              <p className="mt-4 leading-relaxed text-cream/75">{k("rashis.lead")}</p>
            </Reveal>
            <ol aria-label={k("rashis.listLabel")} className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {rashis.map((r) => (
                <li key={r.id} className="border border-gold/25 px-3 py-4 text-center">
                  <span className="block font-heritage text-2xl text-gold" lang="hi">
                    {r.nameHindi}
                  </span>
                  <span className="mt-1 block text-sm text-cream">{r.name}</span>
                  <span className="block text-xs text-cream/55">{r.nameEnglish}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------------------------------------------------------------- Hora, the companion app */}
        <section id="hora" aria-labelledby="hora-title" className="scroll-mt-20 bg-sand px-4 py-24 sm:py-28">
          <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-12">
            <Reveal className="lg:col-span-5">
              <Eyebrow>{k("hora.kicker")}</Eyebrow>
              <AccentHeading id="hora-title" before={k("hora.titleA")} accent={k("hora.titleEm")} className="mt-5 text-4xl sm:text-5xl" />
              <p className="mt-6 font-garamond text-lg leading-relaxed text-umber">{k("hora.lead")}</p>
              <div className="mt-8 font-sans">
                {hora ? (
                  <a
                    href={hora}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center justify-center gap-2 bg-cocoa px-7 py-3.5 ${btnText} text-cream hover:bg-cocoa-soft`}
                  >
                    {k("hora.open")}
                    <ArrowUpRight className="size-4" aria-hidden />
                    <span className="sr-only">({k("hora.newTab")})</span>
                  </a>
                ) : (
                  <p className="inline-flex items-center gap-2 border border-dashed border-cocoa/30 px-6 py-3 text-sm font-semibold text-umber" role="status">
                    {k("hora.comingSoon")}
                  </p>
                )}
              </div>
              <p className="mt-6 text-sm leading-relaxed text-umber">{k("hora.privacy")}</p>
            </Reveal>
            <ul aria-label={k("hora.listLabel")} className="grid gap-5 sm:grid-cols-2 lg:col-span-7">
              {JYOTISH_HORA.map(({ key, icon: I }, i) => (
                <Reveal as="li" key={key} delay={(i % 2) * 120} className="border border-cocoa/10 bg-cream p-6 shadow-sm">
                  <I className="size-6 text-rust" aria-hidden />
                  <h3 className="mt-3 font-heritage text-lg font-bold">{k(`hora.items.${key}.title`)}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-umber">{k(`hora.items.${key}.body`)}</p>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------------------------------------------------------------- how Vanshavali keeps it */}
        <section id="keeping" aria-labelledby="keeping-title" className="scroll-mt-20 px-4 py-24 sm:py-28">
          <div className="mx-auto max-w-6xl">
            <Reveal className="max-w-2xl">
              <Eyebrow>{k("keeping.kicker")}</Eyebrow>
              <AccentHeading id="keeping-title" before={k("keeping.titleA")} accent={k("keeping.titleEm")} className="mt-5 text-4xl sm:text-5xl" />
              <p className="mt-5 text-lg leading-relaxed text-umber">{k("keeping.lead")}</p>
            </Reveal>
            <ul className="mt-12 grid gap-6 md:grid-cols-2">
              {JYOTISH_KEEPING.map(({ key, icon: I }, i) => (
                <Reveal as="li" key={key} delay={(i % 2) * 140} className="flex gap-5 border border-cocoa/10 bg-white/50 p-7 shadow-sm">
                  <I className="mt-1 size-6 shrink-0 text-rust" aria-hidden />
                  <div>
                    <h3 className="font-heritage text-xl font-bold">{k(`keeping.items.${key}.title`)}</h3>
                    <p className="mt-2 leading-relaxed text-umber">{k(`keeping.items.${key}.body`)}</p>
                  </div>
                </Reveal>
              ))}
            </ul>
            <p className="mt-10 flex items-start gap-3 border-l-2 border-rust/50 pl-5 font-sans text-sm leading-relaxed text-umber">
              <Moon className="mt-0.5 size-4 shrink-0 text-rust" aria-hidden />
              {k("keeping.disclaimer")}
            </p>
          </div>
        </section>

        {/* ---------------------------------------------------------------- join */}
        <section aria-labelledby="jyotish-join-title" className="bg-terracotta px-4 py-24 text-center text-cream sm:py-28">
          <Reveal className="mx-auto max-w-2xl">
            <h2 id="jyotish-join-title" className="font-heritage text-4xl leading-[1.08] font-bold sm:text-5xl">
              {k("join.titleA")}
              <em className="mt-1 block font-normal text-gold italic">{k("join.titleEm")}</em>
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-cream/85">{k("join.lead")}</p>
            <div className="mt-9 flex flex-col justify-center gap-3 font-sans sm:flex-row">
              <Link to={startTo} className={`inline-flex items-center justify-center gap-2 bg-mustard px-7 py-3.5 ${btnText} text-cocoa hover:bg-gold`}>
                {startLabel}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link to="/about" className={`inline-flex items-center justify-center border border-cream/50 px-7 py-3.5 ${btnText} text-cream hover:bg-cream/10`}>
                {k("join.about")}
              </Link>
            </div>
          </Reveal>
        </section>
      </main>

      <FloatingDonate to="/about#support" />

      <footer className="bg-cocoa px-4 pt-8 pb-24 font-sans text-xs text-cream/70 sm:pb-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 sm:flex-row">
          <div className="[&_*]:!text-cream">
            <BrandMark to="/" />
          </div>
          <nav aria-label={k("nav")} className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to="/about" className="hover:text-gold">
              {k("join.about")}
            </Link>
            <Link to="/privacy" className="hover:text-gold">
              {t("landing.footer.privacy")}
            </Link>
            <LanguageSwitcher className="sm:hidden [&_select]:border-cream/30 [&_select]:bg-cocoa-soft [&_select]:text-cream" />
          </nav>
          <p className="text-gold/80" lang="sa">
            ॥ परंपरा एवं श्रद्धा ॥
          </p>
        </div>
      </footer>
    </div>
  );
}

/** A quiet field of points behind the hero — decorative only, fixed positions so it never shifts. */
function StarField() {
  const stars = [
    [8, 18, 2], [16, 62, 1], [24, 30, 1.5], [31, 80, 1], [38, 12, 1], [46, 54, 2], [53, 86, 1], [61, 24, 1.5],
    [68, 70, 1], [74, 40, 1], [81, 14, 2], [88, 58, 1], [93, 82, 1.5], [12, 44, 1], [58, 8, 1], [84, 34, 1],
  ] as const;
  return (
    <svg className="absolute inset-0 -z-10 size-full text-gold" aria-hidden preserveAspectRatio="xMidYMid slice" viewBox="0 0 100 100">
      {stars.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r * 0.18} fill="currentColor" opacity={0.25 + (i % 4) * 0.12} />
      ))}
    </svg>
  );
}
