import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { api, createPerson, registerWithTree } from "./helpers";

/** ADR-0048: parents with no marriage recorded still share one line, in every view and in the file. */
test("one line per family in every view, branches fold, and the export holds everyone", async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  const { treeId } = await registerWithTree(context, baseURL!, "Family with no marriages noted");
  const person = async (name: string, sex: string) => (await createPerson(context, baseURL!, treeId, name, "Example", { profile_status: "deceased", sex_at_birth: sex })).id;
  const [father, mother, son, daughter, wife, grandchild] = [await person("Mohan", "male"), await person("Meera", "female"), await person("Ravi", "male"), await person("Uma", "female"), await person("Gita", "female"), await person("Asha", "female")];
  for (const [parent, child] of [[father, son], [mother, son], [father, daughter], [mother, daughter], [son, grandchild], [wife, grandchild]])
    await api(context, "POST", `/trees/${treeId}/relationships`, { person_a_id: parent, person_b_id: child, type: "biological_parent" }, baseURL);

  const chart = page.getByRole("group", { name: "Family tree chart" });
  const cards = chart.locator("[data-node]");
  for (const [dir, who, people, units, ties] of [["complete", father, 6, 2, 2], ["connected", son, 6, 2, 2], ["family", son, 4, 2, 1], ["ancestors", grandchild, 5, 2, 2], ["descendants", father, 4, 2, 0]] as const) {
    await page.goto(`/t/${treeId}/tree/${who}?dir=${dir}`);
    await expect(cards, dir).toHaveCount(people);
    await expect(chart.locator("[data-unit]"), dir).toHaveCount(units);
    await expect(chart.locator("[data-tie]"), dir).toHaveCount(ties);
    // no marriage is recorded, so none is drawn
    await expect(chart.locator("[data-couple], [data-ring]"), dir).toHaveCount(0);
    await expect(chart.locator("[data-parent-edge]"), dir).toHaveCount(0);
  }

  await page.goto(`/t/${treeId}/tree/${son}?view=family`);
  const close = page.getByRole("region", { name: "Immediate family of Ravi Example" });
  await expect(close.getByRole("button", { name: /^Mohan Example/ })).toBeVisible();
  await expect(close.locator("[data-couple]")).toHaveCount(0);
  await expect(close.locator(`[data-drop="${son}"]`)).toHaveCount(1);
  await expect(close.locator("[data-trunk]")).toHaveCount(await close.locator("[data-unit]").count()); // one line down per family

  // both partners carry the control of their shared branch; the keyboard works from either
  await page.goto(`/t/${treeId}/tree/${father}?dir=complete`);
  await expect(cards).toHaveCount(6);
  await expect(chart.locator("[data-node][aria-expanded]")).toHaveCount(4);
  await chart.locator(`[data-id="${mother}"]`).focus();
  await page.keyboard.press("Space");
  await expect(cards).toHaveCount(2);
  // finding someone inside a folded branch opens it again
  await page.getByLabel("Find a person in this view").fill("Asha");
  await page.keyboard.press("Enter");
  await expect(cards).toHaveCount(6);
  await expect(page.getByRole("heading", { name: "Asha Example" })).toBeFocused(); // the panel takes the focus once it has loaded
  await page.keyboard.press("Home");
  await chart.locator(`[data-id="${father}"]`).focus();
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Open all branches" }).click();
  await expect(cards).toHaveCount(6);

  await page.goto(`/t/${treeId}/visualizations?chart=family&root=${father}`);
  await expect(cards.first()).toBeVisible();
  for (let i = 0; i < 8; i++) await page.getByRole("button", { name: "Zoom in" }).click();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download SVG" }).click()]);
  const svg = readFileSync(await file.path(), "utf8");
  for (const name of ["Mohan Example", "Ravi Example", "Uma Example", "Asha Example"]) expect(svg).toContain(name);
  expect(svg).toContain("viewBox");
});
