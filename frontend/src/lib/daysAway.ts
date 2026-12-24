import type { TFunction } from "i18next";

/** "today", "tomorrow", "in 3 days"; for days gone by, "yesterday" and "3 days ago". */
export function daysAway(t: TFunction, days: number): string {
  if (days === 0) return t("reminders.today");
  if (days === 1) return t("reminders.tomorrow");
  if (days === -1) return t("reminders.yesterday");
  return days > 0 ? t("reminders.inDays", { count: days }) : t("reminders.daysAgo", { count: -days });
}

/** Whole days from today, by the reader's own clock, to a date like "2027-01-09". */
export function daysUntil(day: string, now = new Date()): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}

/** Dates the way families here write them: "25 December", not "December 25". */
export const dateLocale = (language: string): string => (language.startsWith("hi") ? "hi-IN" : "en-IN");
