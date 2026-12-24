import type { TFunction } from "i18next";
import type { FamilyOut, GenealogicalDate, PersonOut, VitalSummary } from "../api/types";
import { formatDate } from "./dates";

/** "on 12 March 1950", "in 1950", "around 1950": the date as it reads inside a sentence. */
export function datePhrase(date: VitalSummary["date"] | undefined, t: TFunction, lang: string): string | null {
  const d = date as GenealogicalDate | null | undefined;
  if (!d || d.precision === "unknown" || d.year == null) return null;
  const plain = formatDate({ ...d, precision: d.precision === "circa" ? "exact" : d.precision }, t, lang);
  if (d.precision === "circa") return t("lifeStory.around", { date: plain });
  if (d.precision === "before" || d.precision === "after" || d.precision === "range") return plain;
  return d.day && d.precision !== "month_unknown" ? t("lifeStory.on", { date: plain }) : t("lifeStory.in", { date: plain });
}

export function nameList(names: string[], lang: string): string {
  return new Intl.ListFormat(lang.startsWith("hi") ? "hi" : "en", { type: "conjunction" }).format(names);
}

/**
 * A person's life in a few plain sentences, written again from the record each time it changes
 * (UX audit, "living biography"). Only what is recorded and visible to this reader is said, and
 * nothing is guessed: a missing fact is a missing sentence.
 */
export function lifeStory(person: PersonOut, family: FamilyOut | undefined, t: TFunction, lang: string): string[] {
  const out: string[] = [];
  const name = person.display_name;
  const vital = (kind: "born" | "died", v: VitalSummary | null | undefined) => {
    const when = datePhrase(v?.date, t, lang);
    const place = v?.place_as_recorded || v?.place_name;
    if (when && place) out.push(t(`lifeStory.${kind}WhenWhere`, { name, when, place }));
    else if (when) out.push(t(`lifeStory.${kind}When`, { name, when }));
    else if (place) out.push(t(`lifeStory.${kind}Where`, { name, place }));
  };
  const names = (people: { person?: { display_name: string } | null; hidden?: boolean }[]) => people.flatMap((p) => (p.person && !p.hidden ? [p.person.display_name] : []));

  vital("born", person.birth);
  if (family) {
    const parents = names(family.parents);
    if (parents.length) out.push(t("lifeStory.parents", { count: parents.length, names: nameList(parents, lang) }));
    const siblings = names(family.siblings);
    if (siblings.length) out.push(t("lifeStory.siblings", { count: siblings.length, names: nameList(siblings, lang) }));
    const partners = names(family.unions.map((u) => u.partner));
    if (partners.length) out.push(t("lifeStory.partners", { count: partners.length, names: nameList(partners, lang) }));
    const children = [...new Set(names([...family.unions.flatMap((u) => u.children ?? []), ...family.other_children]))];
    if (children.length) out.push(t("lifeStory.children", { count: children.length, names: nameList(children, lang) }));
  }
  if (person.occupation) out.push(t("lifeStory.work", { work: person.occupation }));
  vital("died", person.death);
  return out;
}
