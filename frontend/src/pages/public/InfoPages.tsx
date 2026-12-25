import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Building2, LifeBuoy, Scale, type LucideIcon } from "lucide-react";
import { siteInfo } from "../../lib/siteInfo";
import { PublicChrome } from "./PublicChrome";

/** Who runs Vanshavali and how to reach them, and the terms of use (UX audit A4). */

function ContactCard({ icon: Icon, title, body, name, email }: { icon: LucideIcon; title: string; body: string; name?: string | null; email: string | null }) {
  const { t } = useTranslation();
  return (
    <section className="rounded-2xl border border-cocoa/10 bg-white p-6">
      <h2 className="flex items-center gap-3 font-heritage text-xl font-bold">
        <Icon className="size-6 shrink-0 text-rust" aria-hidden />
        {title}
      </h2>
      <p className="mt-3 text-base leading-relaxed text-umber">{body}</p>
      {name && <p className="mt-3 text-lg font-semibold">{name}</p>}
      {email ? (
        <a href={`mailto:${email}`} className="mt-1 inline-flex min-h-11 items-center text-lg font-semibold break-all text-rust underline underline-offset-4">
          {email}
        </a>
      ) : (
        <p className="mt-3 text-base">{t("site.contact.notPublished")}</p>
      )}
    </section>
  );
}

export function ContactPage() {
  const { t } = useTranslation();
  const info = siteInfo();
  return (
    <PublicChrome>
      <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
        <h1 className="font-heritage text-4xl font-bold">{t("site.contact.title")}</h1>
        <p className="mt-5 text-lg leading-relaxed text-umber">{t("site.contact.about")}</p>
        <div className="mt-8 grid gap-5">
          <ContactCard icon={LifeBuoy} title={t("site.contact.supportTitle")} body={t("site.contact.supportBody")} email={info.supportEmail} />
          <ContactCard icon={Scale} title={t("site.contact.grievanceTitle")} body={t("site.contact.grievanceBody")} name={info.grievanceName} email={info.grievanceEmail} />
          {info.operatorName && (
            <section className="rounded-2xl border border-cocoa/10 bg-white p-6">
              <h2 className="flex items-center gap-3 font-heritage text-xl font-bold">
                <Building2 className="size-6 shrink-0 text-rust" aria-hidden />
                {t("site.contact.operatorTitle")}
              </h2>
              <p className="mt-3 text-lg font-semibold">{info.operatorName}</p>
              {info.operatorAddress && <address className="mt-1 text-base not-italic text-umber">{info.operatorAddress}</address>}
            </section>
          )}
        </div>
        <p className="mt-8 flex flex-wrap gap-x-6 text-base">
          <Link to="/privacy" className="inline-flex min-h-11 items-center font-medium text-rust underline underline-offset-4">
            {t("landing.footer.privacy")}
          </Link>
          <Link to="/terms" className="inline-flex min-h-11 items-center font-medium text-rust underline underline-offset-4">
            {t("site.terms.title")}
          </Link>
        </p>
      </main>
    </PublicChrome>
  );
}

export const TERMS_SECTIONS = ["account", "content", "living", "conduct", "roles", "service", "ending", "changes"] as const;

export function TermsPage() {
  const { t } = useTranslation();
  const { operatorName } = siteInfo();
  return (
    <PublicChrome>
      <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
        <h1 className="font-heritage text-4xl font-bold">{t("site.terms.title")}</h1>
        <p className="mt-2 text-base text-umber">{t("site.terms.updated")}</p>
        <p className="mt-6 text-lg leading-relaxed">{operatorName ? t("site.terms.introNamed", { operator: operatorName }) : t("site.terms.intro")}</p>
        {TERMS_SECTIONS.map((s) => (
          <section key={s} className="mt-8">
            <h2 className="font-heritage text-2xl font-bold">{t(`site.terms.sections.${s}.title`)}</h2>
            <p className="mt-2 text-lg leading-relaxed text-umber">{t(`site.terms.sections.${s}.body`)}</p>
          </section>
        ))}
        <p className="mt-10">
          <Link to="/contact" className="inline-flex min-h-11 items-center text-lg font-medium text-rust underline underline-offset-4">
            {t("site.contactLink")}
          </Link>
        </p>
      </main>
    </PublicChrome>
  );
}
