/**
 * How to reach Vanshavali (UX audit A4). The published contacts below are the owner's, and every page
 * reads them from here, so the footer, /contact, /privacy and the consent notice cannot disagree.
 * A build may replace one of them; a malformed replacement is ignored and the published value stays.
 *
 *   VITE_SUPPORT_EMAIL            help with accounts and trees
 *   VITE_SUPPORT_WHATSAPP         WhatsApp number for the same help, with country code (+91…)
 *   VITE_GRIEVANCE_EMAIL          privacy requests and complaints
 *   VITE_PRIVACY_CONTACT_EMAIL    privacy requests, if they go elsewhere than complaints
 *   VITE_GRIEVANCE_OFFICER_NAME   named grievance contact (not shown until set)
 *   VITE_OPERATOR_NAME            person or company behind the site (not shown until set)
 *
 * The correspondence address is in the language files (site.contact.address), because it is written in both scripts.
 */
export const PUBLISHED = {
  supportEmail: "support@vanshavali.app",
  grievanceEmail: "grievance@vanshavali.app",
  whatsApp: "+919560304690",
} as const;

/** A plain address only: letters, digits and . _ % + -, so nothing can add mailto headers. */
export function plainEmail(configured: string | undefined): string | null {
  const value = configured?.trim();
  return value && /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(value) ? value : null;
}

/** A full international number (country code first), as shown and as a wa.me link. A 10-digit number is refused: it has no country. */
export function whatsAppContact(configured: string | undefined): { label: string; href: string } | null {
  const digits = configured?.trim().replace(/^\+|[\s-]/g, "") ?? "";
  if (!/^[1-9]\d{10,14}$/.test(digits)) return null;
  const label = digits.startsWith("91") && digits.length === 12 ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}` : `+${digits}`;
  return { label, href: `https://wa.me/${digits}` };
}

const line = (v: string | undefined) => v?.replace(/\s+/g, " ").trim().slice(0, 300) || null;

export function siteInfo() {
  const env = import.meta.env;
  const grievance = plainEmail(env.VITE_GRIEVANCE_EMAIL) ?? PUBLISHED.grievanceEmail;
  return {
    operatorName: line(env.VITE_OPERATOR_NAME),
    supportEmail: plainEmail(env.VITE_SUPPORT_EMAIL) ?? PUBLISHED.supportEmail,
    supportWhatsApp: (whatsAppContact(env.VITE_SUPPORT_WHATSAPP) ?? whatsAppContact(PUBLISHED.whatsApp))!,
    privacyEmail: plainEmail(env.VITE_PRIVACY_CONTACT_EMAIL) ?? grievance,
    grievanceName: line(env.VITE_GRIEVANCE_OFFICER_NAME),
    grievanceEmail: grievance,
  };
}
