import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { api, createPerson, registerVerified, registerWithTree, uniqueEmail } from "./helpers";

/**
 * ADR-0036 in the browser: the optional "Social classification" section on a person's Heritage
 * tab. It is closed and unprompted until opened; lists only suggest and a person's own words are
 * kept; the government category is a closed choice with nothing pre-selected; nothing is filled in
 * from another field; and a family admin who is not the owner never sees the category.
 * Set VSH_E2E_SHOTS to a directory to save screenshots.
 */
const SHOTS = process.env.VSH_E2E_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

type Profile = { attributes: { attribute: string; preferred: { value_text: string | null; value_json: unknown; value_status: string } }[]; withheld_attributes: string[] };

async function addFromList(page: Page, label: string, typed: string, option: RegExp) {
  await page.getByRole("button", { name: `+ ${label}`, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add a heritage fact" });
  await dialog.getByRole("combobox", { name: "Value" }).fill(typed);
  await dialog.getByRole("option", { name: option }).click();
  await expect(dialog.getByText(/Chosen from the list/)).toBeVisible();
  return dialog;
}

test("social classification is optional, suggested from lists and never inferred", async ({ page, browser, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Sharma parivar");
  const asha = await createPerson(ctx, baseURL!, treeId, "Asha", "Sharma", { sex_at_birth: "female", profile_status: "living" });
  const child = await createPerson(ctx, baseURL!, treeId, "Ravi", "Sharma", { sex_at_birth: "male", profile_status: "living" });
  await api(ctx, "POST", `/trees/${treeId}/relationships`, { person_a_id: asha.id, person_b_id: child.id, type: "biological_parent" }, baseURL!);

  await page.goto(`/t/${treeId}/people/${asha.id}`);
  await page.getByRole("combobox", { name: "More sections", exact: true }).selectOption("heritage");

  // closed, and none of the six is prompted for
  const toggle = page.getByRole("button", { name: /Social classification/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "+ Community", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "+ Government category", exact: true })).toHaveCount(0);
  await shot(page, "01-section-closed");

  await toggle.click();
  await expect(page.getByText(/You never have to fill this in/)).toBeVisible();
  for (const label of ["Community", "Sub-community / regional tradition", "Lineage / Vansh", "Gotra", "Clan / Kul", "Government category"]) {
    await expect(page.getByRole("button", { name: `+ ${label}`, exact: true })).toBeVisible();
  }
  await shot(page, "02-section-open-empty");

  // community: picked from the suggestions
  let dialog = await addFromList(page, "Community", "brah", /Brahmin/);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  // sub-community: found by a local spelling; the list is not narrowed by the community
  await page.getByRole("button", { name: "+ Sub-community / regional tradition", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Add a heritage fact" });
  await dialog.getByRole("combobox", { name: "Value" }).fill("sarj");
  await expect(dialog.getByRole("option", { name: /Saryuparin \(Sarjupari\)/ })).toBeVisible();
  await shot(page, "03-sub-community-suggestions");
  await dialog.getByRole("option", { name: /Saryuparin \(Sarjupari\)/ }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  // lineage: the family's own words, nothing picked
  await page.getByRole("button", { name: "+ Lineage / Vansh", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Add a heritage fact" });
  await dialog.getByRole("combobox", { name: "Value" }).fill("Hamara apna vansh");
  await dialog.getByRole("heading", { name: "Add a heritage fact" }).click(); // close the suggestions without choosing
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  // government category: a closed choice, nothing pre-selected
  await page.getByRole("button", { name: "+ Government category", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Add a heritage fact" });
  const category = dialog.getByLabel("Government category", { exact: true });
  await expect(category).toHaveValue("");
  await expect(category.locator("option")).toHaveText(["Not selected", "General", "OBC", "SC", "ST", "Prefer not to say"]);
  const scan = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
  expect(scan.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await shot(page, "04-government-category");
  await category.selectOption("OBC");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText("Brahmin", { exact: true })).toBeVisible();
  await expect(page.getByText("Saryuparin (Sarjupari)", { exact: true })).toBeVisible();
  await expect(page.getByText("Hamara apna vansh", { exact: true })).toBeVisible();
  await expect(page.getByText("OBC", { exact: true })).toBeVisible();
  const page_scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
  expect(page_scan.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await shot(page, "05-section-recorded");

  // stored exactly as chosen or typed, and nothing else appeared: no gotra, no clan, nothing on the child
  const profile = await api<Profile>(ctx, "GET", `/trees/${treeId}/people/${asha.id}/heritage`, undefined, baseURL!);
  const byAttr = Object.fromEntries(profile.attributes.map((a) => [a.attribute, a.preferred]));
  expect(Object.keys(byAttr).sort()).toEqual(["community", "government_category", "jati_or_subgroup", "vansh"]);
  expect(byAttr.community).toMatchObject({ value_text: "Brahmin", value_json: { vocabulary: "community", code: "brahmin" } });
  expect(byAttr.jati_or_subgroup).toMatchObject({ value_json: { vocabulary: "sub_community", code: "saryuparin" } });
  expect(byAttr.vansh).toMatchObject({ value_text: "Hamara apna vansh", value_json: null });
  expect(byAttr.government_category).toMatchObject({ value_text: "OBC", value_json: { vocabulary: "government_category", code: "obc" } });
  const childProfile = await api<Profile>(ctx, "GET", `/trees/${treeId}/people/${child.id}/heritage`, undefined, baseURL!);
  expect(childProfile.attributes).toEqual([]);

  // reopening the page shows the section open, because something is recorded
  await page.reload();
  await page.getByRole("combobox", { name: "More sections", exact: true }).selectOption("heritage");
  await expect(page.getByRole("button", { name: /Social classification/ })).toHaveAttribute("aria-expanded", "true");

  // a family admin who is not the owner: sees the community and sub-community, never the category
  const adminCtx = await browser.newContext({ baseURL });
  const email = uniqueEmail("admin");
  await registerVerified(adminCtx, baseURL!, email, "Family Admin");
  const invite = await api<{ token: string }>(ctx, "POST", `/trees/${treeId}/invitations`, { email, roles: ["FAMILY_ADMIN"] }, baseURL!);
  await api(adminCtx, "POST", `/invitations/${invite.token}/accept`, {}, baseURL!);
  const adminView = await api<Profile>(adminCtx, "GET", `/trees/${treeId}/people/${asha.id}/heritage`, undefined, baseURL!);
  expect(adminView.attributes.map((a) => a.attribute).sort()).toEqual(["community", "jati_or_subgroup", "vansh"]);
  expect(adminView.withheld_attributes).toEqual([]);
  const adminPage = await adminCtx.newPage();
  await adminPage.goto(`/t/${treeId}/people/${asha.id}`);
  await adminPage.getByRole("combobox", { name: "More sections", exact: true }).selectOption("heritage");
  await expect(adminPage.getByText("Brahmin", { exact: true })).toBeVisible();
  await expect(adminPage.getByText("OBC", { exact: true })).toHaveCount(0);
  await shot(adminPage, "06-family-admin-view");
  await adminCtx.close();
});
