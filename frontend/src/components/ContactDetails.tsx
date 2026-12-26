import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Mail, MapPin, MessageCircle, Scale, type LucideIcon } from "lucide-react";
import { siteInfo } from "../lib/siteInfo";

/**
 * The published contacts, written the same way wherever they appear: footer, /contact and /privacy.
 * The caller chooses which ones and how the text looks; the values come from one place (lib/siteInfo.ts).
 */
export type ContactKind = "support" | "grievance" | "whatsapp" | "address";

const ICON: Record<ContactKind, LucideIcon> = { support: Mail, grievance: Scale, whatsapp: MessageCircle, address: MapPin };

export function ContactDetails({ show, labels = true, link, muted = "", className = "" }: { show: readonly ContactKind[]; labels?: boolean; link: string; muted?: string; className?: string }) {
  const { t } = useTranslation();
  const info = siteInfo();
  const mail = (address: string) => (
    <a href={`mailto:${address}`} className={`inline-flex min-h-11 items-center [overflow-wrap:anywhere] ${link}`}>
      {address}
    </a>
  );
  const value: Record<ContactKind, ReactNode> = {
    support: mail(info.supportEmail),
    grievance: mail(info.grievanceEmail),
    whatsapp: (
      <a href={info.supportWhatsApp.href} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center ${link}`}>
        {!labels && <span className="sr-only">{t("pub.contact.whatsapp")} </span>}
        {info.supportWhatsApp.label}
        <span className="sr-only"> ({t("site.contact.newTab")})</span>
      </a>
    ),
    address: <address className="py-2.5 leading-relaxed whitespace-pre-line not-italic">{t("site.contact.address")}</address>,
  };
  return (
    <ul className={className}>
      {show.map((kind) => {
        const Icon = ICON[kind];
        return (
          <li key={kind} className="flex items-start gap-3">
            <Icon className={`mt-3 size-5 shrink-0 ${muted}`} aria-hidden />
            <div className="min-w-0">
              {labels && <p className={`pt-2.5 text-base leading-snug ${muted}`}>{t(`site.contact.label.${kind}`)}</p>}
              {value[kind]}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
