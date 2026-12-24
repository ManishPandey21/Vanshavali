import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Heart } from "lucide-react";
import { Reveal } from "../landing/Reveal";
import { AccentHeading, Eyebrow } from "../landing/heritage";
import { PublicChrome } from "./PublicChrome";
import { useHashScroll } from "./useHashScroll";

/**
 * Guides: the ritual chapters, the keepers of memory, the short articles and the timeline. They used
 * to sit on the home page and made it about 25 phone screens long (UX audit of Dec 2026, A9).
 * Static copy only, no family data.
 */
const HERO_IMAGE = "/landing/hero-tambool.webp";
const HERO_W = 2000;
const HERO_H = 848;

/** A region of the hero photograph, cropped with CSS so the page downloads one image only. */
function PhotoCrop({ x, y, w, h, label, className = "" }: { x: number; y: number; w: number; h: number; label: string; className?: string }) {
  return (
    <div
      role="img"
      aria-label={label}
      className={`w-full bg-sand bg-no-repeat ${className}`}
      style={{
        aspectRatio: `${w} / ${h}`,
        backgroundImage: `url(${HERO_IMAGE})`,
        backgroundSize: `${(HERO_W / w) * 100}% auto`,
        backgroundPosition: `${(x / (HERO_W - w)) * 100}% ${(y / (HERO_H - h)) * 100}%`,
      }}
    />
  );
}

const PILLARS = ["educate", "preserve", "celebrate"] as const;
const NUMERALS = ["I", "II", "III"];

const CHAPTERS = [
  { key: "leaf", n: "01", crop: { x: 1110, y: 396, w: 256, h: 256 }, facts: ["offered", "heard"], imageLeft: true },
  { key: "petal", n: "02", crop: { x: 640, y: 580, w: 300, h: 170 }, facts: ["marigold", "jasmine", "lotus"], imageLeft: false },
  { key: "seed", n: "03", crop: { x: 1110, y: 586, w: 330, h: 165 }, facts: ["whole", "shared"], imageLeft: true },
] as const;

const KEEPERS = [
  { key: "elder", initial: "दा" },
  { key: "panda", initial: "ब" },
  { key: "grandchild", initial: "आ" },
] as const;

const STORIES = ["samskara", "gotra", "kuladevata", "nakshatra"] as const;
const TIMELINE = ["vedic", "shraddha", "puranic", "bahi", "partition", "today"] as const;

const GUIDE_LINKS = ["traditions", "stories", "timeline", "keepers"] as const;

export function GuidesPage() {
  const { t, i18n } = useTranslation();
  const hindi = i18n.language.startsWith("hi");
  useHashScroll();
  return (
    <PublicChrome>
      <main id="main" tabIndex={-1}>
        <section className="px-4 pt-14 pb-4 text-center sm:pt-20">
          <Eyebrow center>{t("site.guides.kicker")}</Eyebrow>
          <h1 className="mx-auto mt-5 max-w-3xl font-heritage text-4xl leading-tight font-bold text-balance sm:text-5xl">{t("site.guides.title")}</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-umber">{t("site.guides.lead")}</p>
          <nav aria-label={t("site.guides.contents")} className="mt-8">
            <ul className="flex flex-wrap justify-center gap-2">
              {GUIDE_LINKS.map((k) => (
                <li key={k}>
                  <a href={`#${k}`} className="inline-flex min-h-11 items-center rounded-full border border-cocoa/20 bg-white px-5 text-base font-medium hover:border-rust hover:text-rust">
                    {t(`landing.nav.${k}`)}
                  </a>
                </li>
              ))}
              <li>
                <Link to="/jyotish" className="inline-flex min-h-11 items-center rounded-full border border-cocoa/20 bg-white px-5 text-base font-medium hover:border-rust hover:text-rust">
                  {t("landing.nav.jyotish")}
                </Link>
              </li>
            </ul>
          </nav>
        </section>

        {/* ---------------------------------------------------------------- purpose */}
        <section aria-labelledby="purpose-title" className="px-4 py-16 sm:py-20">
          <div className="mx-auto max-w-3xl text-center">
            <Reveal>
              <Eyebrow center>{t("landing.purpose.kicker")}</Eyebrow>
              <h2 id="purpose-title" className="mt-6 font-heritage text-4xl leading-tight font-bold text-cocoa/90 sm:text-5xl">
                {t("landing.purpose.titleA")}{" "}
                <Heart className="inline size-10 -translate-y-1 fill-rust text-rust sm:size-12" aria-label={t("landing.purpose.love")} role="img" />{" "}
                {t("landing.purpose.titleB")}
                <span className="mt-3 block font-garamond text-2xl font-medium text-rust" lang="sa">
                  ॥ परंपरा एवं श्रद्धा ॥
                </span>
                <em className="mt-2 block font-normal text-umber italic">{t("landing.purpose.titleC")}</em>
              </h2>
            </Reveal>
            <Reveal delay={120}>
              <p className="mt-10 font-garamond text-xl leading-relaxed text-umber sm:text-2xl">
                {t("landing.purpose.p1a")} <em className="text-rust">{t("landing.purpose.p1em")}</em> {t("landing.purpose.p1b")}
              </p>
              <p className="mx-auto mt-6 max-w-2xl font-sans text-sm leading-relaxed text-umber">
                <strong className="font-semibold text-rust">{t("app.name")}</strong> {t("landing.purpose.p2")}
              </p>
            </Reveal>
          </div>
          <ol className="mx-auto mt-16 grid max-w-4xl gap-10 sm:grid-cols-3">
            {PILLARS.map((k, i) => (
              <Reveal as="li" key={k} delay={i * 140} className="text-left">
                <span className="font-heritage text-4xl text-rust/70" aria-hidden>
                  {NUMERALS[i]}
                </span>
                <h3 className="mt-3 font-heritage text-lg font-bold">{t(`landing.purpose.pillars.${k}.title`)}</h3>
                <p className="mt-2 font-sans text-sm leading-relaxed text-umber">{t(`landing.purpose.pillars.${k}.body`)}</p>
              </Reveal>
            ))}
          </ol>
        </section>

        {/* ---------------------------------------------------------------- three traditions */}
        <div id="traditions" className="scroll-mt-20">
          {CHAPTERS.map((c, ci) => {
            const base = `landing.traditions.${c.key}`;
            return (
              <section
                key={c.key}
                aria-labelledby={`chapter-${c.key}`}
                className={`px-4 py-16 sm:py-20 ${ci % 2 === 1 ? "bg-sand/60" : "bg-cream"}`}
              >
                <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-12">
                  <Reveal className={`lg:col-span-5 ${c.imageLeft ? "" : "lg:order-2"}`}>
                    <div className="relative">
                      <PhotoCrop {...c.crop} label={t(`${base}.imgAlt`)} className="shadow-xl shadow-cocoa/10" />
                      <p className="absolute -bottom-6 left-6 bg-cream px-4 py-2 font-sans shadow-sm">
                        <span className="block text-xs font-semibold text-cocoa">{t(`${base}.imgCaption`)}</span>
                      </p>
                    </div>
                  </Reveal>
                  <div className={`lg:col-span-7 ${c.imageLeft ? "" : "lg:order-1"}`}>
                    <Reveal className="flex items-end gap-4">
                      <span className="font-heritage text-7xl leading-none text-rust/20" aria-hidden>
                        {c.n}
                      </span>
                      <span className="pb-2">
                        <Eyebrow>{t(`${base}.chapter`)}</Eyebrow>
                        <span className="mt-1 block font-garamond text-lg text-umber italic">{t(`${base}.subtitle`)}</span>
                      </span>
                    </Reveal>
                    <Reveal delay={100}>
                      <AccentHeading
                        id={`chapter-${c.key}`}
                        before={t(`${base}.titleA`)}
                        accent={t(`${base}.titleEm`)}
                        after={t(`${base}.titleB`)}
                        className="mt-6 text-4xl sm:text-5xl"
                      />
                    </Reveal>
                    <Reveal delay={180}>
                      <p className="mt-6 font-garamond text-lg leading-relaxed text-umber first-letter:float-left first-letter:mt-1 first-letter:mr-3 first-letter:font-heritage first-letter:text-6xl first-letter:leading-[0.8] first-letter:text-rust">
                        {t(`${base}.p1`)}
                      </p>
                      <p className="mt-4 font-garamond text-lg leading-relaxed text-umber">{t(`${base}.p2`)}</p>
                      <blockquote className="mt-7 border-l-2 border-rust/50 pl-5">
                        <p className="font-heritage text-xl text-rust italic" lang="sa">
                          {t(`${base}.quote`)}
                        </p>
                        <p className="mt-1 font-garamond text-lg text-umber italic">“{t(`${base}.quoteMeaning`)}”</p>
                        <footer className="mt-1 font-sans text-xs text-umber">— {t(`${base}.quoteSource`)}</footer>
                      </blockquote>
                    </Reveal>
                    <dl className={`mt-9 grid gap-6 font-sans ${c.facts.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                      {c.facts.map((f, fi) => (
                        <Reveal key={f} delay={240 + fi * 120} className="border-t border-cocoa/15 pt-3">
                          <dt className={`text-rust ${hindi ? "text-sm font-semibold" : "text-[11px] font-semibold tracking-[0.2em] uppercase"}`}>
                            {t(`${base}.facts.${f}.label`)}
                          </dt>
                          <dd className="mt-1 text-sm text-umber">{t(`${base}.facts.${f}.body`)}</dd>
                        </Reveal>
                      ))}
                    </dl>
                  </div>
                </div>
              </section>
            );
          })}
        </div>

        {/* ---------------------------------------------------------------- keepers of memory */}
        <section id="keepers" aria-labelledby="keepers-title" className="scroll-mt-20 bg-cocoa px-4 py-16 text-cream sm:py-20">
          <div className="mx-auto max-w-6xl">
            <Reveal className="mx-auto max-w-2xl text-center">
              <Eyebrow tone="gold" center>
                {t("landing.keepers.kicker")}
              </Eyebrow>
              <h2 id="keepers-title" className="mt-5 font-heritage text-4xl leading-[1.08] font-bold sm:text-5xl">
                {t("landing.keepers.titleA")}
                <em className="mt-1 block font-normal text-gold italic">{t("landing.keepers.titleB")}</em>
              </h2>
              <p className="mt-5 text-lg text-cream/75">{t("landing.keepers.lead")}</p>
            </Reveal>
            <ul className="mt-16 grid gap-10 border-t border-cream/10 pt-12 md:grid-cols-3">
              {KEEPERS.map((k, i) => (
                <Reveal as="li" key={k.key} delay={i * 150}>
                  <span className="font-heritage text-4xl leading-none text-gold/70" aria-hidden>
                    “
                  </span>
                  <p className="mt-2 font-garamond text-xl leading-relaxed text-cream/85 italic">{t(`landing.keepers.items.${k.key}.body`)}</p>
                  <p className="mt-6 flex items-center gap-3 font-sans">
                    <span className="grid size-10 place-items-center rounded-full border border-gold/40 bg-rust/30 text-sm text-gold" lang="hi" aria-hidden>
                      {k.initial}
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-cream">{t(`landing.keepers.items.${k.key}.title`)}</span>
                      <span className="block text-xs text-gold/80">{t(`landing.keepers.items.${k.key}.role`)}</span>
                    </span>
                  </p>
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------------------------------------------------------------- stories & guides */}
        <section id="stories" aria-labelledby="stories-title" className="scroll-mt-20 bg-sand/60 px-4 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl">
            <Reveal className="max-w-2xl">
              <Eyebrow>{t("landing.stories.kicker")}</Eyebrow>
              <AccentHeading
                id="stories-title"
                before={t("landing.stories.titleA")}
                accent={t("landing.stories.titleEm")}
                after={t("landing.stories.titleB")}
                className="mt-5 text-4xl sm:text-5xl"
              />
            </Reveal>
            <ul className="mt-12 grid gap-6 md:grid-cols-2">
              {STORIES.map((k, i) => (
                <Reveal as="li" key={k} delay={(i % 2) * 140} className="flex flex-col border border-cocoa/10 bg-cream p-7 shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
                  <span className="self-start rounded-sm bg-rust/10 px-2.5 py-1 font-sans text-[11px] font-semibold text-rust">{t(`landing.stories.items.${k}.tag`)}</span>
                  <h3 className="mt-4 font-heritage text-2xl leading-snug font-bold">{t(`landing.stories.items.${k}.title`)}</h3>
                  <p className="mt-3 flex-1 leading-relaxed text-umber">{t(`landing.stories.items.${k}.body`)}</p>
                  <p className="mt-5 font-sans text-xs font-semibold text-rust">{t(`landing.stories.items.${k}.inApp`)}</p>
                  {k === "nakshatra" && (
                    <Link to="/jyotish" className="mt-3 inline-flex min-h-11 items-center gap-1.5 self-start font-sans text-base font-semibold text-cocoa underline-offset-4 hover:text-rust hover:underline">
                      {t("landing.stories.items.nakshatra.more")}
                      <ArrowRight className="size-3.5" aria-hidden />
                    </Link>
                  )}
                </Reveal>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------------------------------------------------------------- timeline */}
        <section id="timeline" aria-labelledby="timeline-title" className="scroll-mt-20 px-4 py-16 sm:py-20">
          <div className="mx-auto max-w-5xl">
            <Reveal className="text-center">
              <Eyebrow center>{t("landing.timeline.kicker")}</Eyebrow>
              <AccentHeading
                id="timeline-title"
                before={t("landing.timeline.titleA")}
                accent={t("landing.timeline.titleEm")}
                className="mt-5 text-4xl sm:text-5xl"
              />
            </Reveal>
            <ol className="relative mt-16 before:absolute before:top-0 before:bottom-0 before:left-3 before:w-px before:bg-rust/25 md:before:left-1/2">
              {TIMELINE.map((k, i) => {
                const right = i % 2 === 1;
                return (
                  <Reveal as="li" key={k} delay={80} className="relative grid pb-14 pl-10 last:pb-0 md:grid-cols-2 md:pl-0">
                    <span className="absolute top-3 left-3 size-2.5 -translate-x-1/2 rotate-45 bg-rust md:left-1/2" aria-hidden />
                    <div className={right ? "md:col-start-2 md:pl-12" : "md:pr-12 md:text-right"}>
                      <p className="font-heritage text-4xl text-rust/45">{t(`landing.timeline.items.${k}.era`)}</p>
                      <h3 className="mt-1 font-heritage text-lg font-bold">{t(`landing.timeline.items.${k}.title`)}</h3>
                      <p className="mt-2 font-sans text-sm leading-relaxed text-umber">{t(`landing.timeline.items.${k}.body`)}</p>
                    </div>
                  </Reveal>
                );
              })}
            </ol>
          </div>
        </section>

      </main>
    </PublicChrome>
  );
}
