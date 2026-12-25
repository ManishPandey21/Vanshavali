import { expect, it } from "vitest";
import i18n from "../i18n";
import type { AncestryOut } from "../api/types";
import { ancestrySummary } from "./chartSummary";

const a = {
  root_id: "r", generations: 4, summary: "Ancestors of Asha Rao over 4 generations: 1 known, 0 private, 3 not yet recorded.", missing_slots: [3, 4, 5],
  nodes: [
    { slot: 1, generation: 0, side: "self", hidden: false, person: { id: "r", display_name: "Asha Rao" } },
    { slot: 2, generation: 1, side: "paternal", hidden: false, person: { id: "f", display_name: "Ravi Rao" } },
  ],
} as unknown as AncestryOut;

it("says the same in Hindi as the server says in English", async () => {
  expect(ancestrySummary(a, i18n.getFixedT("en"), "en")).toBe(a.summary);
  await i18n.changeLanguage("hi");
  expect(ancestrySummary(a, i18n.t, "hi")).toBe("Asha Rao के पूर्वज, 4 पीढ़ियों तक: 1 दर्ज, 0 निजी, 3 अभी दर्ज नहीं।");
  await i18n.changeLanguage("en");
});
