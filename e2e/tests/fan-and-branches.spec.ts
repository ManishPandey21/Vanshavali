import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";
import { api, createPerson, registerWithTree } from "./helpers";

/**
 * ADR-0040, through the real SPA and API: centre the fan on a person from the fan itself (and go
 * back along the trail), and open a relative's family branch from a card in the family chart.
 */
type Ids = Record<string, string>;

async function seed(ctx: BrowserContext, baseURL: string, treeId: string): Promise<Ids> {
  const ids: Ids = {};
  const sex: Record<string, "male" | "female"> = { Dada: "male", Ramesh: "male", Chacha: "male", Nana: "male", Nani: "female", Mama: "male", Anita: "female", Son: "male" };
  for (const n of Object.keys(sex)) ids[n] = (await createPerson(ctx, baseURL, treeId, n, "Verma", { profile_status: "deceased", sex_at_birth: sex[n] })).id;
  const link = (a: string, b: string, type: string) => api(ctx, "POST", `/trees/${treeId}/relationships`, { person_a_id: ids[a], person_b_id: ids[b], type }, baseURL);
  for (const kid of ["Ramesh", "Chacha"]) await link("Dada", kid, "biological_parent");
  for (const p of ["Nana", "Nani"]) for (const kid of ["Anita", "Mama"]) await link(p, kid, "biological_parent");
  await link("Nana", "Nani", "spouse");
  await link("Anita", "Ramesh", "spouse");
  await link("Ramesh", "Son", "biological_parent");
  await link("Anita", "Son", "biological_parent");
  return ids;
}

test("centre the fan on an ancestor from the fan, then go back along the trail", async ({ context, page, baseURL }) => {
  const { treeId } = await registerWithTree(context, baseURL!, "Verma parivar");
  const ids = await seed(context, baseURL!, treeId);
  await page.goto(`/t/${treeId}/visualizations?chart=fan&root=${ids.Son}`);
  const fan = page.getByRole("group", { name: "Fan chart" });
  await expect(fan.getByRole("button", { name: /^Anita Verma/ })).toBeVisible();

  // double-click a sector: the fan is now Anita's, with her parents in it
  await fan.getByRole("button", { name: /^Anita Verma/ }).dblclick();
  await expect(page).toHaveURL(new RegExp(`root=${ids.Anita}`));
  await expect(fan.getByRole("button", { name: /^Nani Verma/ })).toBeVisible();
  await expect(fan.getByRole("button", { name: /^Dada Verma/ })).toHaveCount(0);
  const trail = page.getByRole("navigation", { name: "Earlier centres" });
  await expect(trail).toContainText("Son Verma");

  // keyboard: C on a focused person re-centres too
  await fan.getByRole("button", { name: /^Nana Verma/ }).focus();
  await page.keyboard.press("c");
  await expect(page).toHaveURL(new RegExp(`root=${ids.Nana}`));
  // an owner sees where a parent is missing, and can add one from the gap
  await expect(fan.getByRole("button", { name: "Add a parent of Nana Verma" }).first()).toBeVisible();

  // the browser's Back returns to the previous centre; the trail jumps straight back to the first
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`root=${ids.Anita}`));
  await trail.getByRole("button", { name: "Son Verma" }).click();
  await expect(page).toHaveURL(new RegExp(`root=${ids.Son}`));
  await expect(fan.getByRole("button", { name: /^Dada Verma/ })).toBeVisible();

  // clearing the centre opens the search, never resets to a default; choosing someone shows their ancestors
  await page.getByRole("button", { name: "Clear Son Verma" }).click();
  const search = page.getByRole("combobox", { name: "Centred on" });
  await expect(search).toBeFocused();
  await expect(page).toHaveURL(/root=(&|$)/);
  await expect(fan).toHaveCount(0);
  await search.fill("Nani");
  await page.getByRole("option", { name: /^\S* ?Nani Verma/ }).click();
  await expect(page).toHaveURL(new RegExp(`root=${ids.Nani}`));
  await expect(fan.getByRole("button", { name: /^Nani Verma/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/root=(&|$)/);
  await page.goForward();

  // the wide shape is a choice in the URL
  await page.getByLabel("Fan shape").selectOption("full");
  await expect(fan).toHaveAttribute("data-shape", "full");
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations).toEqual([]);
});

test("open and hide an in-law's family branch from the family chart", async ({ context, page, baseURL }) => {
  const { treeId } = await registerWithTree(context, baseURL!, "Verma parivar");
  const ids = await seed(context, baseURL!, treeId);
  await page.goto(`/t/${treeId}/tree/${ids.Ramesh}?dir=family`);
  // a card in the chart (the person panel lists relatives as buttons too)
  const card = (name: string) => page.locator("[data-node]").and(page.getByRole("button", { name: new RegExp(`^${name} Verma`) }));
  const anita = page.getByRole("button", { name: /^Anita Verma.*Press F to show their parents and siblings/ });
  await expect(anita).toBeVisible();
  await expect(card("Mama")).toHaveCount(0);
  // Ramesh's brother is not in the plain view either, so his card offers a branch too
  await expect(page.getByRole("button", { name: /^Ramesh Verma.*Press F to show/ })).toBeVisible();

  // the small control above her card opens her parents and brother
  await anita.locator('[data-family="show"]').click();
  await expect(card("Mama")).toBeVisible();
  await expect(card("Nani")).toBeVisible();
  await expect(page.getByText("1 family opened")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Showing Anita Verma's parents and siblings." })).toBeAttached();

  // F on her card hides it again
  await page.getByRole("button", { name: /^Anita Verma.*Press F to hide their family again/ }).press("f");
  await expect(card("Mama")).toHaveCount(0);

  // the person panel offers the same, and "Hide all" returns to the plain view
  await page.getByRole("button", { name: /^Anita Verma/ }).click();
  await page.getByRole("button", { name: "Show Anita Verma's parents and siblings" }).click();
  await expect(card("Mama")).toBeVisible();
  const axe = await new AxeBuilder({ page }).include("main").analyze();
  expect(axe.violations).toEqual([]);
  await page.getByRole("button", { name: "Hide all opened families" }).click();
  await expect(card("Mama")).toHaveCount(0);
});


test("failed family expansion reports the error and retries without claiming success", async ({ context, page, baseURL }) => {
  const { treeId } = await registerWithTree(context, baseURL!, "Branch retry family");
  const ids = await seed(context, baseURL!, treeId);
  let failing = true;
  await page.route(`**/trees/${treeId}/people/${ids.Anita}/branch**`, async (route) => {
    if (failing) await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "unavailable", message: "Temporarily unavailable", details: null } }) });
    else await route.continue();
  });
  await page.goto(`/t/${treeId}/tree/${ids.Ramesh}?dir=family`);
  await page.getByRole("button", { name: /^Anita Verma.*Press F to show/ }).locator('[data-family="show"]').click();
  await expect(page.getByRole("alert")).toContainText("Could not open Anita Verma's family.");
  await expect(page.locator("[data-node]").and(page.getByRole("button", { name: /^Mama Verma/ }))).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Showing Anita Verma's parents and siblings." })).toHaveCount(0);
  await expect(page.getByText("1 family opened")).toHaveCount(0);
  failing = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.locator("[data-node]").and(page.getByRole("button", { name: /^Mama Verma/ }))).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Showing Anita Verma's parents and siblings." })).toBeAttached();
});
