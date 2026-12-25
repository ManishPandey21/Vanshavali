import i18n from "i18next";
import type { AncestryOut, LifespansOut, StoryOut } from "../api/types";

/**
 * Charts and the timeline in the reader's language (audit item 58): the server names eras and kinds
 * of event and sums a chart up in English; these say the same in the language of the page. Names of
 * people, and titles the family wrote, stay as recorded.
 */
const known = (key: string) => i18n.exists(key);

/** "Naming ceremony" → नामकरण. Anything that is not one of our own kinds is the family's own title. */
export function kindWord(label: string): string {
  const key = label.trim().toLowerCase().replace(/ /g, "_");
  for (const list of ["lifeEventCategory", "eventType"]) if (/^[a-z_]+$/.test(key) && known(`enum.${list}.${key}`)) return i18n.t(`enum.${list}.${key}`);
  return label;
}

export function eraWord(period: { label: string; start_year: number }): string {
  return known(`hm.era.${period.start_year}`) ? i18n.t(`hm.era.${period.start_year}`) : period.label;
}

const num = (text: string, re: RegExp) => Number(re.exec(text)?.[1] ?? 0);

export function lifespansInWords(d: LifespansOut): LifespansOut {
  const together = /At most (\d+) .*\(around (\d+)\)/.exec(d.summary ?? "");
  const count = num(d.summary ?? "", /^(\d+) lifespans/);
  return {
    ...d,
    periods: (d.periods ?? []).map((p) => ({ ...p, label: eraWord(p) })),
    rows: (d.rows ?? []).map((r) => ({ ...r, events: (r.events ?? []).map((e) => ({ ...e, label: kindWord(e.label) })) })),
    summary: count
      ? [i18n.t("hm.lifespans", { count, from: d.min_year, to: d.max_year }), together && Number(together[1]) > 1 ? i18n.t("hm.together", { count: Number(together[1]), year: together[2] }) : ""].filter(Boolean).join(" ")
      : i18n.t("hm.noLifespans"),
  };
}

export function storyInWords(d: StoryOut): StoryOut {
  const years = (d.events ?? []).map((e) => e.year).filter((y): y is number => !!y);
  const count = (d.events ?? []).length;
  const span = years.length ? { from: years[0], to: years[years.length - 1] } : null;
  return {
    ...d,
    events: (d.events ?? []).map((e) => ({ ...e, label: e.title || kindWord(e.label) })),
    summary: span && span.from !== span.to ? i18n.t("hm.storySpan", { count, ...span }) : i18n.t("hm.story", { count }),
  };
}

export function ancestryInWords(d: AncestryOut): AncestryOut {
  const s = d.summary ?? "";
  const name = /^Ancestors of (.*) over \d+ generations:/.exec(s)?.[1];
  if (name === undefined || !i18n.language.startsWith("hi")) return d; // the server's English is already a sentence
  const parts = [
    i18n.t("hm.ancestors.known", { count: num(s, /(\d+) known/) }),
    ["toComplete", num(s, /(\d+) to complete/)] as const,
    ["private", num(s, /(\d+) private/)] as const,
    ["missing", num(s, /(\d+) not yet recorded/)] as const,
  ].map((p) => (typeof p === "string" ? p : p[1] ? i18n.t(`hm.ancestors.${p[0]}`, { count: p[1] }) : ""));
  return { ...d, summary: `${i18n.t("hm.ancestors.of", { name })}: ${parts.filter(Boolean).join(" · ")}` };
}
