import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Building2, LifeBuoy, MessageCircle, Scale, type LucideIcon } from "lucide-react";
import { siteInfo } from "../../lib/siteInfo";
import { PublicChrome } from "./PublicChrome";

/** Who runs Vanshavali and how to reach them, and the terms of use (UX audit A4). */

function ContactCard({ icon: Icon, title, body, name, email, whatsApp }: { icon: LucideIcon; title: string; body: string; name?: string | null; email: string | null; whatsApp?: { label: string; href: string } | null }) {
  const { t } = useTranslation();
  const link = "inline-flex min-h-11 items-center gap-2 text-lg font-semibold break-all text-rust underline underline-offset-4";
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-3 font-display text-xl font-bold">
        <Icon className="size-6 shrink-0 text-rust" aria-hidden />
        {title}
      </h2>
      <p className="mt-3 text-base leading-relaxed text-umber">{body}</p>
      {name && <p className="mt-3 text-lg font-semibold">{name}</p>}
      <div className="mt-1 flex flex-col items-start">
        {email && (
          <a href={`mailto:${email}`} className={link}>
            {email}
          </a>
        )}
        {whatsApp && (
          <a href={whatsApp.href} target="_blank" rel="noopener noreferrer" className={link}>
            <MessageCircle className="size-5 shrink-0" aria-hidden />
            <span>
              {t("pub.contact.whatsapp")} {whatsApp.label}
            </span>
          </a>
        )}
      </div>
    </section>
  );
}

/** What a visitor can do today, most of it without anyone's help. Every line is a working part of the product. */
const SELF_HELP = [
  { key: "signIn", to: "/forgot-password" },
  { key: "correct", to: null },
  { key: "leave", to: "/account" },
  { key: "privacy", to: "/privacy" },
] as const;

function SelfHelp({ contactMissing }: { contactMissing: boolean }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="self-help" className="card p-6">
      <h2 id="self-help" className="font-display text-xl font-bold">
        {t("pub.contact.selfHelpTitle")}
      </h2>
      {contactMissing && <p className="mt-3 text-base leading-relaxed text-umber">{t("site.contact.notPublished")}</p>}
      <ul className="mt-2 divide-y divide-stone-200">
        {SELF_HELP.map(({ key, to }) => (
          <li key={key} className="py-3 last:pb-0">
            <p className="text-base font-semibold">{t(`pub.contact.${key}.title`)}</p>
            <p className="mt-1 text-base leading-relaxed text-umber">{t(`pub.contact.${key}.body`)}</p>
            {to && (
              <Link to={to} className="inline-flex min-h-11 items-center gap-1.5 text-base font-semibold text-rust underline-offset-4 hover:underline">
                {t(`pub.contact.${key}.action`)}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ContactPage() {
  const { t } = useTranslation();
  const info = siteInfo();
  const support = !!(info.supportEmail || info.supportWhatsApp);
  const grievance = !!(info.grievanceName || info.grievanceEmail);
  return (
    <PublicChrome>
      <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-4 py-10 sm:py-16">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">{t("site.contact.title")}</h1>
        <p className="mt-4 text-lg leading-relaxed text-umber">{t("site.contact.about")}</p>
        <div className="mt-8 grid gap-5">
          {support && <ContactCard icon={LifeBuoy} title={t("site.contact.supportTitle")} body={t("site.contact.supportBody")} email={info.supportEmail} whatsApp={info.supportWhatsApp} />}
          {grievance && <ContactCard icon={Scale} title={t("site.contact.grievanceTitle")} body={t("site.contact.grievanceBody")} name={info.grievanceName} email={info.grievanceEmail} />}
          <SelfHelp contactMissing={!support && !info.grievanceEmail} />
          {info.operatorName && (
            <section className="card p-6">
              <h2 className="flex items-center gap-3 font-display text-xl font-bold">
                <Building2 className="size-6 shrink-0 text-rust" aria-hidden />
                {t("site.contact.operatorTitle")}
              </h2>
              <p className="mt-3 text-lg font-semibold">{info.operatorName}</p>
              {info.operatorAddress && <address className="mt-1 text-base not-italic text-umber">{info.operatorAddress}</address>}
            </section>
          )}
        </div>
        <p className="mt-8 flex flex-wrap gap-x-6 text-base">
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
      <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-4 py-10 sm:py-16">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">{t("site.terms.title")}</h1>
        <p className="mt-2 text-base text-umber">{t("site.terms.updated")}</p>
        <p className="mt-6 text-lg leading-relaxed">{operatorName ? t("site.terms.introNamed", { operator: operatorName }) : t("site.terms.intro")}</p>
        {TERMS_SECTIONS.map((s) => (
          <section key={s} className="mt-8">
            <h2 className="font-display text-xl font-bold sm:text-2xl">{t(`site.terms.sections.${s}.title`)}</h2>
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
