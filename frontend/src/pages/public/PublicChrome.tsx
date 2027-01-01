import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Heart, Menu, X } from "lucide-react";
import { useMe } from "../../api/hooks/auth";
import { ContactDetails } from "../../components/ContactDetails";
import { BrandMark } from "../../components/layout/AppShell";
import { LanguageSwitcher, LanguageToggle } from "../../components/layout/LanguageSwitcher";
import { TextSizeControl } from "../../components/layout/TextSizeControl";
import { buttonClass } from "../../components/ui/Button";
import { PRIMARY } from "./buttons";
import "./public.css";

/**
 * Header and footer of every public page. The header row is logo, language, Sign in and a menu
 * button, which fits a 320 px phone without scrolling (UX audit D1); section links, the Jyotish
 * guide and "Start your tree" are in the menu until there is room for them beside the logo.
 */
const SECTIONS = [
  { id: "how", key: "how" },
  { id: "features", key: "features" },
  { id: "trust", key: "trust" },
] as const;

export function PublicChrome({ children, landing = false }: { children: ReactNode; landing?: boolean }) {
  const { t } = useTranslation();
  const me = useMe();
  const signedIn = !!me.data;
  const { pathname } = useLocation();
  const startTo = signedIn ? "/" : "/register";
  const startShort = signedIn ? t("landing.cta.goToTrees") : t("landing.cta.startShort");
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const sectionLink = (id: string, label: string, className: string) =>
    landing ? (
      <a key={id} href={`#${id}`} className={className} onClick={() => setOpen(false)}>
        {label}
      </a>
    ) : (
      <Link key={id} to={`/about#${id}`} className={className}>
        {label}
      </Link>
    );
  const links = (className: string) => [
    ...SECTIONS.map((s) => sectionLink(s.id, t(`landing.nav.${s.key}`), className)),
    <Link key="guides" to="/guides" className={className} aria-current={pathname === "/guides" ? "page" : undefined}>
      {t("landing.nav.guides")}
    </Link>,
  ];
  const menuLink = "flex min-h-12 items-center rounded-lg px-3 text-lg font-medium text-cocoa hover:bg-sand";
  const footLink = "inline-flex min-h-11 items-center text-base hover:text-gold sm:min-h-9";

  return (
    <div className="heritage min-h-dvh overflow-x-clip bg-cream font-sans text-cocoa">
      <a href="#main" className="sr-only-focusable absolute top-2 left-2 z-50 rounded bg-white px-3 py-2 font-sans text-sm font-medium">
        {t("nav.skipToContent")}
      </a>
      <header className="sticky top-0 z-40 border-b border-cocoa/10 bg-cream/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 max-[359px]:gap-1 max-[359px]:px-2 sm:px-6 sm:py-3">
          <BrandMark to="/" />
          <nav aria-label={t("landing.nav.label")} className="hidden lg:block">
            <ul className="flex items-center gap-7 text-base font-medium text-umber">
              {links("inline-flex min-h-11 items-center rounded hover:text-rust").map((l) => (
                <li key={l.key}>{l}</li>
              ))}
            </ul>
          </nav>
          <div className="flex items-center gap-1 whitespace-nowrap max-[359px]:gap-0 sm:gap-3">
            <Link
              to="/support"
              aria-current={pathname === "/support" ? "page" : undefined}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 text-base font-semibold text-rust hover:bg-sand max-[359px]:px-1 sm:px-3"
            >
              <Heart className="size-5 shrink-0" aria-hidden />
              <span className="max-sm:sr-only">{t("landing.support.donate")}</span>
            </Link>
            <LanguageToggle className="sm:hidden" />
            <LanguageSwitcher className="hidden sm:flex" />
            {!signedIn && (
              <Link to="/login" className="inline-flex min-h-11 items-center rounded px-2 text-base font-semibold text-rust hover:bg-sand max-[359px]:px-1 sm:px-3">
                {t("auth.login")}
              </Link>
            )}
            <Link to={startTo} className={`${buttonClass("primary")} max-sm:hidden`}>
              {startShort}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <button
              ref={button}
              type="button"
              aria-expanded={open}
              aria-controls="public-menu"
              onClick={() => setOpen((v) => !v)}
              className="grid size-11 place-items-center rounded-lg text-cocoa hover:bg-sand lg:hidden"
            >
              {open ? <X className="size-6" aria-hidden /> : <Menu className="size-6" aria-hidden />}
              <span className="sr-only">{open ? t("site.closeMenu") : t("site.openMenu")}</span>
            </button>
          </div>
        </div>
        {open && (
          <nav id="public-menu" aria-label={t("site.menu")} className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-cocoa/10 bg-cream px-3 py-3 lg:hidden">
            {links(menuLink)}
            <Link to="/jyotish" className={menuLink}>
              {t("landing.nav.jyotish")}
            </Link>
            <Link to="/contact" className={menuLink}>
              {t("site.contactLink")}
            </Link>
            <Link to={startTo} className={`${PRIMARY} mt-2 w-full`}>
              {signedIn ? t("landing.cta.goToTrees") : t("landing.cta.start")}
              <ArrowRight className="size-5" aria-hidden />
            </Link>
            <TextSizeControl className="mt-3 border-t border-cocoa/10 px-3 pt-3" />
          </nav>
        )}
      </header>

      {children}

      <footer className="bg-cocoa px-4 pt-12 pb-8 text-cream/90">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-8 md:grid-cols-3 lg:grid-cols-[1.5fr_1fr_1fr_1.6fr]">
          <div className="col-span-2 md:col-span-3 lg:col-span-1">
            <div className="[&_*]:!text-cream">
              <BrandMark to="/" />
            </div>
            <p className="mt-4 max-w-sm text-lg text-cream/90">{t("landing.footer.tagline")}</p>
            <p className="mt-2 text-sm text-gold" lang="sa">
              ॥ वसुधैव कुटुम्बकम् ॥
            </p>
            <TextSizeControl className="mt-5 max-w-64" />
          </div>
          <nav aria-label={t("landing.footer.explore")}>
            <p className="text-base font-semibold text-cream">{t("landing.footer.explore")}</p>
            <div className="mt-2 flex flex-col items-start">
              {links(footLink)}
              <Link to="/jyotish" className={footLink}>
                {t("landing.nav.jyotish")}
              </Link>
            </div>
          </nav>
          <nav aria-label={t("site.aboutHeading")}>
            <p className="text-base font-semibold text-cream">{t("site.aboutHeading")}</p>
            <div className="mt-2 flex flex-col items-start">
              {!signedIn && (
                <Link to="/register" className={footLink}>
                  {t("auth.createAccount")}
                </Link>
              )}
              <Link to="/contact" className={footLink}>
                {t("site.contactLink")}
              </Link>
              <Link to="/privacy" className={footLink}>
                {t("landing.footer.privacy")}
              </Link>
              <Link to="/terms" className={footLink}>
                {t("site.terms.title")}
              </Link>
              <Link to="/support" className={footLink}>
                {t("landing.support.donateTitle")}
              </Link>
            </div>
          </nav>
          <section aria-labelledby="footer-contact" className="col-span-2 md:col-span-1">
            <h2 id="footer-contact" className="font-sans text-base font-semibold text-cream">
              {t("site.contact.footerTitle")}
            </h2>
            <ContactDetails show={["support", "grievance", "whatsapp", "address"]} labels={false} muted="text-gold" link="hover:text-gold" className="mt-1 text-base" />
          </section>
        </div>
        <div className="mx-auto mt-10 flex max-w-6xl flex-col items-center justify-between gap-3 border-t border-cream/10 pt-6 text-sm sm:flex-row">
          <p className="flex flex-wrap items-center justify-center gap-1.5">
            {t("landing.footer.builtWithA")}
            <Heart className="size-3.5 fill-rust text-rust" aria-hidden />
            <span className="sr-only">{t("landing.footer.love")}</span>
            {t("landing.footer.builtWithB")}
          </p>
          <p className="text-gold" lang="sa">
            ॥ परंपरा एवं श्रद्धा ॥
          </p>
        </div>
      </footer>
    </div>
  );
}
