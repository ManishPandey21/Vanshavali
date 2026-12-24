import type { TFunction } from "i18next";

/** "today", "tomorrow", "in 3 days"; for days gone by, "yesterday" and "3 days ago". */
export function daysAway(t: TFunction, days: number): string {
  if (days === 0) return t("reminders.today");
  if (days === 1) return t("reminders.tomorrow");
  if (days === -1) return t("reminders.yesterday");
  return days > 0 ? t("reminders.inDays", { count: days }) : t("reminders.daysAgo", { count: -days });
}

/** Dates the way families here write them: "25 December", not "December 25". */
export const dateLocale = (language: string): string => (language.startsWith("hi") ? "hi-IN" : "en-IN");
