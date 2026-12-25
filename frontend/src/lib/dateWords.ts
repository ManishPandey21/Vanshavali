import type { TFunction } from "i18next";

/** The parts of a family date the server sends (calendar, reminders, history). */
interface About {
  title?: string | null;
  name?: string | null;
  type: string;
  category?: string | null;
}
interface FamilyDate {
  kind?: string | null;
  about?: About | null;
  label?: string | null;
}

const YEARLY = ["birthday", "anniversary", "memorial"];

/**
 * "Asha's birthday" / "आशा का जन्मदिन", in the language of the page and not of the account (audit
 * item 58), with the same words as the family's home page. Names, and the family's own title for an
 * event, stay as they were written.
 */
export function familyDateLabel(d: FamilyDate, t: TFunction): string | null {
  const { about } = d;
  if (!about) return d.label ?? null;
  if (about.title) return about.title;
  if (d.kind && YEARLY.includes(d.kind)) return t(`familyHome.date.${d.kind}`, { name: about.name || t("hm.someone") });
  const what = about.category ? t(`enum.lifeEventCategory.${about.category}`) : t(`enum.eventType.${about.type}`);
  return about.name ? `${what} — ${about.name}` : what;
}
