import { describe, expect, it } from "vitest";
import i18n from "../i18n";
import { historyValue, isTechnical } from "./history";

const say = (field: string, v: unknown, lang = "en") => historyValue(i18n.getFixedT(lang), lang, "person", field, v);

describe("history in words (audit item 50)", () => {
  it("says codes, booleans and empty values in the reader's language", async () => {
    await i18n.changeLanguage("hi");
    await i18n.changeLanguage("en");
    expect(say("profile_status", "living")).toBe("Living");
    expect(say("profile_status", "living", "hi")).toBe("जीवित");
    expect(say("occupation", null)).toBe("not recorded");
    expect(say("is_provisional", true)).toBe("yes");
  });
  it("does not present the server's placeholder as somebody's name", () => {
    expect(say("preferred_display_name", "Unnamed")).toBe("not recorded");
    expect(say("occupation", "Unnamed")).toBe("Unnamed");
  });
  it("keeps ids and codes for Details", () => {
    expect(isTechnical("mother_tongue_code")).toBe(true);
    expect(isTechnical("occupation", "Teacher")).toBe(false);
  });
});
