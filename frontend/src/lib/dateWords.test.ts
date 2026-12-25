import { afterEach, describe, expect, it } from "vitest";
import i18n from "../i18n";
import type { AncestryOut, LifespansOut, StoryOut } from "../api/types";
import { familyDateLabel } from "./dateWords";
import { ancestryInWords, eraWord, kindWord, lifespansInWords, storyInWords } from "./vizWords";

const latin = /[A-Za-z]{2,}/;

describe("dates and charts in the reader's language (audit item 58)", () => {
  afterEach(() => i18n.changeLanguage("en").then(() => undefined));

  it("names a birthday, an anniversary, a barsi and an event from parts", async () => {
    const about = { title: null, name: "Meenakshi Iyer", type: "birth", category: null };
    const birthday = { kind: "birthday", label: "Meenakshi Iyer's birthday", about };
    expect(familyDateLabel(birthday, i18n.t)).toBe("Meenakshi Iyer's birthday");
    await i18n.changeLanguage("hi");
    expect(familyDateLabel(birthday, i18n.t)).toBe("Meenakshi Iyer का जन्मदिन");
    expect(familyDateLabel({ kind: "memorial", about }, i18n.t)).toBe("Meenakshi Iyer की बरसी");
    expect(familyDateLabel({ kind: "one_time", label: "x", about: { ...about, name: "आशा", type: "religious_ceremony", category: "naming_ceremony" } }, i18n.t)).not.toMatch(latin);
    expect(familyDateLabel({ kind: "birthday", about: { ...about, name: null } }, i18n.t)).toBe("परिवार के एक सदस्य का जन्मदिन");
    // the family's own title is a name: it stays as written
    expect(familyDateLabel({ kind: "one_time", about: { ...about, title: "Griha Pravesh" } }, i18n.t)).toBe("Griha Pravesh");
  });

  it("names eras and kinds of event, and sums charts up", async () => {
    await i18n.changeLanguage("hi");
    expect(eraWord({ label: "British Raj", start_year: 1858 })).toBe("ब्रिटिश राज");
    expect(eraWord({ label: "New era", start_year: 2090 })).toBe("New era");
    expect(kindWord("Naming ceremony")).not.toMatch(latin);
    expect(kindWord("Shifted to Pune")).toBe("Shifted to Pune");
    const lifespans = lifespansInWords({
      rows: [],
      periods: [{ label: "British Raj", start_year: 1858, end_year: 1947 }],
      min_year: 1890,
      max_year: 2026,
      summary: "9 lifespans from 1890 to 2026. At most 6 of them were alive at the same time (around 1960).",
    } as unknown as LifespansOut);
    expect(lifespans.summary).toBe("9 लोग, 1890 से 2026 तक। 1960 के आसपास इनमें से 6 एक साथ जीवित थे।");
    expect(lifespans.periods![0]!.label).toBe("ब्रिटिश राज");
    const ancestry = ancestryInWords({ summary: "Ancestors of Asha over 4 generations: 6 known, 1 private, 3 not yet recorded." } as unknown as AncestryOut);
    expect(ancestry.summary).toBe("Asha के पूर्वज: 6 दर्ज · 1 निजी · 3 अभी दर्ज नहीं");
  });

  it("never says “1 life events”", () => {
    const one = { events: [{ label: "Birth", year: 1950 }], summary: "Asha: 1 life events, from 1950 to 1950." } as unknown as StoryOut;
    expect(storyInWords(one).summary).toBe("1 moment recorded.");
  });
});
