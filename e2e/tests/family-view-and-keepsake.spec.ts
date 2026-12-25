import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { api, createPerson, registerWithTree } from "./helpers";

/** ADR-0042 / ADR-0047: the family view up to the grandparents, and the printed book and poster. */
async function axe(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), label).toEqual([]);
}
const born = (year: number) => ({ birth: { date: { precision: "exact", year, month: 7, day: 14 } } });

test("the tree opens on the family elder, shows grandparents, and prints without living people's dates", async ({ page, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Deshmukh parivar");
  const add = (given: string, extra: Record<string, unknown>) => createPerson(ctx, baseURL!, treeId, given, "Deshmukh", extra);
  const dada = await add("Vishnu", { ...born(1921), sex_at_birth: "male", profile_status: "deceased" });
  const papa = await add("Suresh", { ...born(1950), sex_at_birth: "male", profile_status: "deceased" });
  const me = await add("Leela", { ...born(1983), sex_at_birth: "female", profile_status: "living" });
  const parentOf = (parent: string, child: string) =>
    api(ctx, "POST", `/trees/${treeId}/relationships`, { type: "biological_parent", person_a_id: parent, person_b_id: child }, baseURL!);
  await parentOf(dada.id, papa.id);
  await parentOf(papa.id, me.id);

  // nobody is linked to this account: open on the whole family, not on an empty search box
  await page.goto(`/t/${treeId}/tree`);
  await expect(page.getByRole("heading", { level: 1, name: "Whole family" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Vishnu Deshmukh,/ })).toBeVisible();

  // from Leela, her father and her father's father are both in view, and the gaps can be filled
  await page.goto(`/t/${treeId}/tree/${me.id}?view=family`);
  const view = page.getByRole("region", { name: /Leela Deshmukh/ });
  await expect(view.getByRole("button", { name: /^Suresh Deshmukh/ })).toBeVisible();
  await expect(view.getByRole("button", { name: /^Vishnu Deshmukh/ })).toBeVisible();
  await expect(view.getByRole("button", { name: "Add Suresh's mother" })).toBeVisible();
  await axe(page, "family view with grandparents");

  // the book: dates for those who have died, a name only for the living
  await page.goto(`/t/${treeId}/keepsake`);
  // it starts with the person who has the most family around them; anybody else can be chosen
  await expect(page.getByRole("button", { name: "Make the book" })).toBeEnabled();
  await page.getByRole("button", { name: /Clear/ }).click();
  await expect(page.getByText("Choose a person above; the poster and the book start from them.")).toBeVisible();
  await page.getByRole("combobox", { name: "Start with" }).fill("Leela");
  await page.getByRole("option", { name: /Leela Deshmukh/ }).click();
  await axe(page, "keepsake");
  await page.getByRole("button", { name: "Make the book" }).click();
  const main = page.locator("main");
  await expect(main.getByText(/1921/).first()).toBeVisible();
  await expect(main).toContainText("Leela Deshmukh");
  // the chooser above shows her year to a member who may see it; what is printed does not
  await page.emulateMedia({ media: "print" });
  await expect(main).toHaveText(/./, { useInnerText: true });
  await expect(main).toContainText("Leela Deshmukh", { useInnerText: true });
  await expect(main).not.toContainText("1983", { useInnerText: true });
});
