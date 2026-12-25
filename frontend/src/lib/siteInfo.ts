/**
 * Who runs this site and how to reach them (UX audit A4). All of it is build-time configuration:
 * nothing is invented, and a value that is missing or malformed is simply not shown.
 *
 *   VITE_OPERATOR_NAME            person or company behind the site
 *   VITE_OPERATOR_ADDRESS         postal address (one line)
 *   VITE_SUPPORT_EMAIL            help with accounts and trees
 *   VITE_SUPPORT_WHATSAPP         WhatsApp number for the same help, with country code (+91…)
 *   VITE_PRIVACY_CONTACT_EMAIL    privacy requests (falls back to the support address)
 *   VITE_GRIEVANCE_OFFICER_NAME   named grievance contact
 *   VITE_GRIEVANCE_EMAIL          grievance address (falls back to privacy, then support)
 */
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
  const support = plainEmail(env.VITE_SUPPORT_EMAIL);
  const privacy = plainEmail(env.VITE_PRIVACY_CONTACT_EMAIL) ?? support;
  return {
    operatorName: line(env.VITE_OPERATOR_NAME),
    operatorAddress: line(env.VITE_OPERATOR_ADDRESS),
    supportEmail: support ?? privacy,
    supportWhatsApp: whatsAppContact(env.VITE_SUPPORT_WHATSAPP),
    privacyEmail: privacy,
    grievanceName: line(env.VITE_GRIEVANCE_OFFICER_NAME),
    grievanceEmail: plainEmail(env.VITE_GRIEVANCE_EMAIL) ?? privacy,
  };
}
