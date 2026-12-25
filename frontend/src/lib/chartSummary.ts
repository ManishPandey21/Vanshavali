import type { TFunction } from "i18next";
import type { AncestryOut, LifespansOut, StoryOut } from "../api/types";

/** The server writes chart summaries in English; other languages say the same from the same data. */
type Lang = string | undefined;
const english = (lang: Lang) => !lang || lang.startsWith("en");

export function ancestrySummary(a: AncestryOut, t: TFunction, lang: Lang): string {
  if (english(lang)) return a.summary ?? "";
  const others = a.nodes.filter((n) => n.slot > 1);
  return t("chart.summary.ancestry", {
    name: a.nodes.find((n) => n.slot === 1)?.person?.display_name ?? "",
    generations: a.generations,
    recorded: others.filter((n) => !n.hidden).length,
    hidden: a.nodes.filter((n) => n.hidden).length,
    missing: a.missing_slots?.length ?? 0,
  });
}

export function lifespanSummary(l: LifespansOut, t: TFunction, lang: Lang): string {
  if (english(lang)) return l.summary ?? "";
  return l.rows.length ? t("chart.summary.lifespans", { lives: l.rows.length, from: l.min_year, to: l.max_year }) : t("chart.summary.noLifespans");
}

export function storySummary(s: StoryOut, t: TFunction, lang: Lang): string {
  if (english(lang)) return s.summary ?? "";
  return t("chart.summary.story", { name: s.person.display_name, events: s.events.length });
}
