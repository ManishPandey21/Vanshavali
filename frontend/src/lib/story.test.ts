import { describe, expect, it } from "vitest";
import type { FamilyOut, PersonOut } from "../api/types";
import i18n from "../i18n";
import { lifeStory } from "./story";
import { photoCaption } from "./photos";

const rel = (name: string | null) => ({ hidden: !name, person: name ? { id: name, display_name: name, profile_status: "living" } : null });
const person = {
  id: "p",
  display_name: "Mohan Iyer",
  profile_status: "deceased",
  occupation: "Teacher",
  birth: { date: { precision: "exact", calendar: "gregorian", year: 1950, month: 3, day: 12 }, place_as_recorded: "Mysuru" },
  death: { date: { precision: "circa", calendar: "gregorian", year: 2011 } },
} as unknown as PersonOut;
const family = { parents: [rel("Raghav Iyer"), rel(null)], siblings: [], unions: [{ partner: rel("Lata Iyer"), children: [rel("Anand"), rel("Uma")] }], other_children: [] } as unknown as FamilyOut;

describe("lifeStory", () => {
  it("says what is recorded, in order, and never mentions a hidden relative", () => {
    const s = lifeStory(person, family, i18n.getFixedT("en"), "en");
    expect(s[0]).toBe("Mohan Iyer was born on 12 March 1950 in Mysuru.");
    expect(s.join(" ")).toContain("Raghav Iyer");
    expect(s.join(" ")).toContain("Anand and Uma");
    expect(s.at(-1)).toContain("around 2011");
    expect(s).toHaveLength(6);
  });

  it("has nothing to say when nothing is recorded", () => {
    expect(lifeStory({ id: "p", display_name: "A", profile_status: "unknown" } as PersonOut, undefined, i18n.getFixedT("en"), "en")).toEqual([]);
  });
});

describe("photoCaption", () => {
  it.each(["IMG_2031.jpg", "WhatsApp Image 2025-01-02 at 10.11.12 AM", "DSC01234", "20240105_101112", "scan 3"])("hides the file name %s", (n) => expect(photoCaption(n)).toBe(""));
  it.each(["Papa in Shimla, 1974", "Wedding", "Dadi at 80"])("keeps %s", (n) => expect(photoCaption(n)).toBe(n));
  it("hides a title that is the file's own name", () => expect(photoCaption("holiday", "Holiday.png")).toBe(""));
});
