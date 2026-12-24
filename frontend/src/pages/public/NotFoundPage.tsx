import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Home, Sprout } from "lucide-react";
import { useMe } from "../../api/hooks/auth";
import { siteInfo } from "../../lib/siteInfo";
import { PublicChrome } from "./PublicChrome";

/** A wrong address says so, with a way home and to help (UX audit A8), instead of showing the home page. */
export function NotFoundPage() {
  const { t } = useTranslation();
  const signedIn = !!useMe().data;
  const { supportEmail } = siteInfo();
  return (
    <PublicChrome>
      <main id="main" tabIndex={-1} className="mx-auto flex min-h-[60dvh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
        <span className="grid size-20 place-items-center rounded-full bg-leaf-50 text-leaf-700">
          <Sprout className="size-10" aria-hidden />
        </span>
        <h1 className="mt-6 font-heritage text-4xl font-bold">{t("site.notFound.title")}</h1>
        <p className="mt-4 text-lg leading-relaxed text-umber">{t("site.notFound.body")}</p>
        <div className="mt-8 flex w-full flex-col justify-center gap-3 sm:flex-row">
          <Link to="/" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-rust px-6 text-lg font-semibold text-cream hover:bg-terracotta">
            <Home className="size-5" aria-hidden />
            {signedIn ? t("landing.cta.goToTrees") : t("site.notFound.home")}
          </Link>
          {supportEmail ? (
            <a href={`mailto:${supportEmail}`} className="inline-flex min-h-12 items-center justify-center rounded-lg border border-cocoa/30 px-6 text-lg font-semibold hover:bg-sand">
              {t("site.notFound.help")}
            </a>
          ) : (
            <Link to="/contact" className="inline-flex min-h-12 items-center justify-center rounded-lg border border-cocoa/30 px-6 text-lg font-semibold hover:bg-sand">
              {t("site.notFound.help")}
            </Link>
          )}
        </div>
      </main>
    </PublicChrome>
  );
}
