import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { api, createPerson, registerWithTree } from "./helpers";

/**
 * ADR-0026 amendment: a reader may choose draft relationship words in another language. They are
 * told the words are drafts before and after choosing, Hindi stays the default for Hindi readers,
 * and each script is drawn with a bundled font fetched only when it is needed.
 */
const LANGUAGES = [
  { value: "bho|bhojpur", word: "बड़का बाबूजी", font: null },
  { value: "mr|maharashtra", word: "काका", font: null },
  { value: "gu|gujarat", word: "કાકા", font: "Noto Sans Gujarati" },
  { value: "bn|west_bengal", word: "জ্যাঠা", font: "Noto Sans Bengali" },
  { value: "ta|tamil_nadu", word: "பெரியப்பா", font: "Noto Sans Tamil" },
  { value: "te|andhra_telangana", word: "పెదనాన్న", font: "Noto Sans Telugu" },
];

test("choose draft relationship words in six more languages", async ({ page, baseURL }, info) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Rao parivar");
  const make = (n: string, status: string, year?: number) =>
    createPerson(ctx, baseURL!, treeId, n, "Rao", { sex_at_birth: "male", profile_status: status, ...(year ? { birth: { date: { precision: "year_only", year } } } : {}) });
  const dada = await make("Shyam", "deceased");
  const father = await make("Ramesh", "deceased", 1960);
  const uncle = await make("Suresh", "deceased", 1950);
  const me = await make("Aarav", "living");
  for (const [a, b] of [[dada, father], [dada, uncle], [father, me]]) await api(ctx, "POST", `/trees/${treeId}/relationships`, { person_a_id: a.id, person_b_id: b.id, type: "biological_parent" }, baseURL!);

  for (const [i, { value, word, font }] of LANGUAGES.entries()) {
    await page.setViewportSize(i % 2 ? { width: 1280, height: 900 } : { width: 390, height: 844 });
    await page.goto("/account");
    const card = page.getByRole("region", { name: "Relationship words" });
    await expect(card.getByLabel("Relationship words in").locator(`option[value="${value}"]`)).toContainText("draft");
    await card.getByLabel("Relationship words in").selectOption(value);
    await expect(card.getByText(/Draft words, not yet reviewed by a native speaker/)).toBeVisible();
    if (value.startsWith("ta")) {
      await card.screenshot({ path: info.outputPath("choose.png") });
      const scan = await new AxeBuilder({ page }).include("[aria-labelledby=kin-pref]").analyze();
      expect(scan.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
    }
    const saved = page.waitForResponse((r) => r.url().includes("/me/kinship-preference") && r.ok());
    await card.getByRole("button", { name: "Save" }).click();
    await saved;

    await page.goto(`/t/${treeId}/relationship?from=${me.id}&to=${uncle.id}`);
    await expect(page.getByRole("heading", { name: new RegExp(word) })).toBeVisible();
    await expect(page.getByText("Draft word, not yet reviewed by a native speaker")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (font)
      await expect
        .poll(() => page.evaluate((f) => [...document.fonts].some((x) => x.family.replace(/["']/g, "") === f && x.status === "loaded"), font))
        .toBe(true);
    await page.locator("[aria-labelledby=rel-result]").screenshot({ path: info.outputPath(`${value.split("|")[0]}.png`) });
  }
});
