import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, BookOpenText, Download, EyeOff, Lock, Network, ScrollText, Sprout, UserCog, Users, type LucideIcon } from "lucide-react";
import { api } from "../../api/client";
import type { SiteImpactOut } from "../../api/types";
import { useMe } from "../../api/hooks/auth";
import { PublicChrome } from "../public/PublicChrome";
import { useHashScroll } from "../public/useHashScroll";
import { GrowingTree } from "./GrowingTree";
import { TreePlanter } from "./TreePlanter";
import { Reveal } from "./Reveal";
import { AccentHeading, Eyebrow } from "./heritage";
import { ON_DARK, ON_DARK_OUTLINE, PRIMARY } from "../public/buttons";

/**
 * Public landing page ("/" for signed-out visitors, "/about" for everyone). Static copy only — it
 * reads no family data, so nothing here can leak a person's details. Body copy is set in the app's
 * Noto Sans and headings in Noto Serif, with the matching Devanagari faces for Hindi (ADR-0050).
 * The "plant your tree" builder keeps what a visitor types in this browser only (lib/treeDraft.ts)
 * and never sends it from here. The hero picture (Ganesha in a courtyard) is the owner's.
 */

/** Below this, a count says "new" rather than "trusted", so it is not shown (UX audit A10). */
export const COMMUNITY_COUNT_MIN = 1000;

const ARCHIVE_POINTS = [
  { key: "kinship", icon: Network },
  { key: "heritage", icon: ScrollText },
  { key: "together", icon: Users },
  { key: "private", icon: Lock },
] as const;

export function LandingPage() {
  const { t, i18n } = useTranslation();
  const me = useMe();
  const impact = useQuery({
    queryKey: ["public", "site-impact"],
    queryFn: () => api.get<SiteImpactOut>("/public/site-impact"),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const signedIn = !!me.data;
  const hindi = i18n.language.startsWith("hi");
  useHashScroll();
  // New visitors go straight to registration; "Sign in" in the header is for people with an account.
  const startTo = signedIn ? "/" : "/register";
  const families = impact.data?.family_trees ?? 0;
  const startLabel = signedIn ? t("landing.cta.goToTrees") : t("landing.cta.start");

  return (
    <PublicChrome landing>
      <main id="main">
        {/* ---------------------------------------------------------------- hero */}
        {/* One picture fills the whole section, with a brown shade over it that is nearly solid behind the
            words and clears towards the statue (.hero-shade in index.css). The shade keeps the text at
            4.5:1 or better; e2e/tests/audit-pub.spec.ts measures it. The section runs 2rem under the
            "plant" card so the picture has no edge there. */}
        <section aria-labelledby="hero-title" className="relative isolate -mb-8 overflow-hidden bg-hearth pb-8 text-cream">
          <picture>
            <source media="(min-width: 1024px)" srcSet="/landing/ganesh-wide.webp" width={1760} height={849} />
            <source media="(min-width: 640px)" srcSet="/landing/ganesh-tablet.webp" width={1200} height={1125} />
            <img
              src="/landing/ganesh-tall.webp"
              width={900}
              height={1350}
              alt={t("landing.hero.sceneAlt")}
              {...{ fetchpriority: "high" }}
              decoding="async"
              className="absolute inset-x-0 top-0 -z-20 h-auto w-full max-w-none lg:h-full lg:object-cover lg:object-[75%_58%]"
            />
          </picture>
          <div className="hero-shade absolute inset-0 -z-10" aria-hidden />
          <div className="mx-auto grid max-w-6xl px-4 lg:min-h-[min(86vh,760px)] lg:grid-cols-2 lg:items-center lg:gap-10">
            <div className="pt-[54vw] pb-14 sm:pt-[36vw] sm:pb-16 lg:py-20">
              <p className="mb-3 text-base text-gold max-sm:hidden">{t("landing.hero.eyebrow")}</p>
              <h1 id="hero-title" className={`font-display text-[2.45rem] font-bold sm:text-6xl lg:text-[3.6rem] xl:text-[4rem] ${hindi ? "leading-[1.3]" : "leading-[1.1]"}`}>
                <span className="block">{t("landing.hero.titleA")}</span>{" "}
                <span className="block text-gold">{t("landing.hero.titleB")}</span>{" "}
                <span className="block">{t("landing.hero.titleC")}</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-cream/90 lg:text-xl lg:leading-relaxed">{t("landing.hero.lead")}</p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap lg:mt-9">
                <Link to={startTo} className={ON_DARK}>
                  {startLabel}
                  <ArrowRight className="size-5" aria-hidden />
                </Link>
                <a href="#plant" className={ON_DARK_OUTLINE}>
                  <Sprout className="size-5 text-gold" aria-hidden />
                  {t("landing.cta.tryIt")}
                </a>
              </div>
              <p className="mt-5 flex items-center gap-2 text-base text-cream/90">
                <Lock className="size-4 text-gold" aria-hidden />
                {t("landing.hero.chipPrivate")}
              </p>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- plant your tree (try before signing up) */}
        <section id="plant" className="relative z-10 scroll-mt-20 bg-gradient-to-b from-transparent from-[2rem] to-cream to-[2rem] px-4 pb-4">
          <div className="mx-auto max-w-5xl">
            <TreePlanter signedIn={signedIn} />
          </div>
        </section>

        {/* ---------------------------------------------------------------- the family tree (living archive) */}
        <section id="features" aria-labelledby="archive-title" className="scroll-mt-20 overflow-hidden bg-sand px-4 py-10 sm:py-20">
          <div className="mx-auto max-w-6xl">
            <Reveal className="mx-auto max-w-2xl text-center">
              <Eyebrow center>{t("landing.archive.kicker")}</Eyebrow>
              <h2 id="archive-title" className="mt-4 font-display text-3xl leading-[1.2] font-bold sm:text-5xl">
                {t("landing.archive.titleA")}
                <span className="mt-1 block text-rust">{t("landing.archive.titleB")}</span>
              </h2>
              <p className="mt-5 text-lg leading-relaxed text-umber">{t("landing.archive.lead")}</p>
            </Reveal>

            <div className="mt-8 grid items-center gap-8 sm:mt-12 sm:gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <div>
                <ul className="grid gap-3 text-base">
                  {ARCHIVE_POINTS.map(({ key, icon: I }, i) => (
                    <Reveal as="li" key={key} delay={150 + i * 120} className="flex gap-3 border-b border-cocoa/10 pb-3">
                      <I className="mt-0.5 size-4 shrink-0 text-rust" aria-hidden />
                      <span>
                        <strong className="font-semibold text-cocoa">{t(`landing.archive.points.${key}.title`)}</strong>{" "}
                        <span className="text-umber">{t(`landing.archive.points.${key}.body`)}</span>
                      </span>
                    </Reveal>
                  ))}
                </ul>
              </div>

              <Reveal as="figure" delay={200} className="m-0 min-w-0">
                <GrowingTree />
                <figcaption className="mt-4 mx-auto max-w-prose text-center text-base text-umber">{t("landing.archive.caption")}</figcaption>
              </Reveal>
            </div>

          </div>
        </section>

        <HowItWorks startTo={startTo} startLabel={startLabel} />
        <KeptInTrust />

        <GuidesTeaser />

        {/* ---------------------------------------------------------------- join */}
        <section aria-labelledby="join-title" className="bg-terracotta px-4 py-14 text-center text-cream sm:py-28">
          <Reveal className="mx-auto max-w-2xl">
            <h2 id="join-title" className="font-display text-3xl leading-[1.2] font-bold sm:text-5xl">
              {t("landing.join.titleA")}
              <span className="mt-1 block text-gold">{t("landing.join.titleEm")}</span>
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-cream/90">{t("landing.join.lead")}</p>
            <div className="mt-9 flex flex-col justify-center gap-3 font-sans sm:flex-row">
              <Link
                to={startTo}
                className={ON_DARK}
              >
                {startLabel}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              {!signedIn && (
                <Link
                  to="/login"
                  className={ON_DARK_OUTLINE}
                >
                  {t("auth.login")}
                </Link>
              )}
            </div>
            {families >= COMMUNITY_COUNT_MIN && (
              <p className="mt-6 text-lg font-semibold">{t("site.communityCount", { n: new Intl.NumberFormat(hindi ? "hi-IN" : "en-IN").format(families) })}</p>
            )}
            <p className="mt-4 text-base text-cream/90">{t("landing.join.note")}</p>
          </Reveal>
        </section>
      </main>

    </PublicChrome>
  );
}

/* ---------------------------------------------------------------- how it works
 * Three steps, each tied to something that works today: the "Plant your tree" card on this page,
 * sign-up (adding relatives from any profile, approximate dates, photos and documents), and the
 * privacy section below (email invitations with a role, private WhatsApp claim links).
 */
const STEPS: { key: "seed" | "memories" | "invite"; icon: LucideIcon; numeral: string }[] = [
  { key: "seed", icon: Sprout, numeral: "१" },
  { key: "memories", icon: BookOpenText, numeral: "२" },
  { key: "invite", icon: Users, numeral: "३" },
];

function HowItWorks({ startTo, startLabel }: { startTo: string; startLabel: string }) {
  const { t } = useTranslation();
  const actions = {
    seed: { href: "#plant", label: t("landing.how.steps.seed.action"), internal: false },
    memories: { href: startTo, label: startLabel, internal: true },
    invite: { href: "#trust", label: t("landing.how.steps.invite.action"), internal: false },
  } as const;
  return (
    <section id="how" aria-labelledby="how-title" className="paper-grain scroll-mt-20 bg-cream px-4 py-10 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <Reveal className="mx-auto max-w-2xl text-center">
          <Eyebrow center>{t("landing.how.kicker")}</Eyebrow>
          <AccentHeading id="how-title" before={t("landing.how.titleA")} accent={t("landing.how.titleEm")} className="mt-4 text-3xl sm:text-5xl" />
          <p className="mt-5 text-lg leading-relaxed text-umber">{t("landing.how.lead")}</p>
        </Reveal>
        {/* The connecting thread: vertical on phones, horizontal through the medallions from md up. */}
        <ol className="relative mt-10 grid gap-8 before:absolute before:top-2 before:bottom-2 before:left-7 before:w-px before:bg-rust/30 md:grid-cols-3 md:gap-8 md:before:top-7 md:before:right-[16.66%] md:before:bottom-auto md:before:left-[16.66%] md:before:h-px md:before:w-auto">
          {STEPS.map(({ key, icon: Icon, numeral }, i) => {
            const a = actions[key];
            const linkClass = "mt-1 inline-flex min-h-11 items-center gap-1.5 rounded text-base font-semibold text-rust underline-offset-4 hover:underline";
            return (
              <Reveal as="li" key={key} delay={i * 140} className="relative grid grid-cols-[3.5rem_1fr] content-start gap-x-5 md:grid-cols-1 md:text-center">
                <span className="relative z-10 grid size-14 place-items-center rounded-full border border-rust/40 bg-cream text-rust shadow-sm md:mx-auto" aria-hidden>
                  <Icon className="size-6" />
                  <span className="absolute -top-1.5 -right-1.5 grid size-7 place-items-center rounded-full bg-rust font-display text-sm leading-none text-cream" lang="hi">
                    {numeral}
                  </span>
                </span>
                <div className="md:mt-6">
                  <p className="text-xs font-semibold text-rust">{t("landing.how.stepN", { n: i + 1 })}</p>
                  <h3 className="mt-1 font-display text-2xl font-bold">{t(`landing.how.steps.${key}.title`)}</h3>
                  <p className="mx-auto mt-3 max-w-sm leading-relaxed text-umber">{t(`landing.how.steps.${key}.body`)}</p>
                  {a.internal ? (
                    <Link to={a.href} className={linkClass}>
                      {a.label}
                      <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  ) : (
                    <a href={a.href} className={linkClass}>
                      {a.label}
                      <ArrowRight className="size-4" aria-hidden />
                    </a>
                  )}
                </div>
              </Reveal>
            );
          })}
        </ol>
        <Reveal className="mt-10 hidden text-center sm:block" delay={100}>
          <Link to={startTo} className={PRIMARY}>
            {startLabel}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- kept in trust
 * Every promise here is enforced by the server today (backend/app/authz/privacy.py and
 * permissions.py; docs/security/privacy-model.md). Change the copy only together with the code.
 */
const PROMISES: { key: "private" | "living" | "control" | "yours"; icon: LucideIcon }[] = [
  { key: "private", icon: Lock },
  { key: "living", icon: EyeOff },
  { key: "control", icon: UserCog },
  { key: "yours", icon: Download },
];

function KeptInTrust() {
  const { t } = useTranslation();
  return (
    <section id="trust" aria-labelledby="trust-title" className="scroll-mt-20 bg-cream px-4 pb-14 sm:pb-20">
      <div className="paper-grain-dark mx-auto max-w-6xl overflow-hidden rounded-2xl bg-cocoa px-5 py-10 text-cream shadow-2xl shadow-cocoa/20 sm:px-12 sm:py-14">
        <Reveal className="mx-auto max-w-2xl text-center">
          <Eyebrow tone="gold" center>
            {t("landing.trust.kicker")}
          </Eyebrow>
          <AccentHeading id="trust-title" before={t("landing.trust.titleA")} accent={t("landing.trust.titleEm")} tone="gold" className="mt-4 text-3xl sm:text-5xl" />
          <p className="mt-5 text-lg leading-relaxed text-cream/90">{t("landing.trust.lead")}</p>
        </Reveal>
        <ul className="mt-8 grid gap-x-10 gap-y-5 md:grid-cols-2">
          {PROMISES.map(({ key, icon: Icon }, i) => (
            <Reveal as="li" key={key} delay={(i % 2) * 120} className="flex gap-4 border-t border-cream/10 pt-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-cream/10 text-gold" aria-hidden>
                <Icon className="size-5" />
              </span>
              <div>
                <h3 className="font-display text-xl font-bold text-cream">{t(`landing.trust.items.${key}.title`)}</h3>
                <p className="mt-2 leading-relaxed text-cream/90">{t(`landing.trust.items.${key}.body`)}</p>
              </div>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The ritual chapters and articles live on /guides; the home page keeps one short invitation to them. */
function GuidesTeaser() {
  const { t } = useTranslation();
  return (
    <section id="guides" aria-labelledby="guides-title" className="scroll-mt-20 bg-sand/60 px-4 py-10 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <h2 id="guides-title" className="font-display text-3xl font-bold sm:text-4xl">{t("site.guides.teaserTitle")}</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-3">
          {(["samskara", "gotra", "kuladevata"] as const).map((k) => (
            <li key={k}>
              <Link to="/guides#stories" className="flex h-full flex-col rounded-xl border border-cocoa/10 bg-cream p-5 hover:border-rust">
                <span className="text-sm font-semibold text-rust">{t(`landing.stories.items.${k}.tag`)}</span>
                <span className="mt-1 font-display text-xl leading-snug font-bold">{t(`landing.stories.items.${k}.title`)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link to="/guides" className="mt-6 inline-flex min-h-11 items-center gap-2 text-lg font-semibold text-rust underline-offset-4 hover:underline">
          {t("site.guides.all")}
          <ArrowRight className="size-5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
