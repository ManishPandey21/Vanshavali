import { expect, test } from "@playwright/test";
import { createPerson, registerWithTree } from "./helpers";

/**
 * Search boxes mirror their query into the URL. They used to be bound to the URL directly; React
 * Router applies navigations in a transition, so fast input (a quick typist on a slow phone, an IME,
 * a keyboard macro) lost characters: typing "Manish Kumar" left "r". The query must survive any
 * typing speed, be reflected in the URL once settled, and come back on browser back.
 */
test("People and Search keep fast-typed text and restore the query on back", async ({ page, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Pandey parivar");
  await createPerson(ctx, baseURL!, treeId, "Manish", "Kumar");

  await page.goto(`/t/${treeId}/people`);
  const box = page.getByRole("main").getByRole("searchbox");
  await box.click();
  await page.keyboard.type("Manish Kumar"); // no delay between keys
  await expect(box).toHaveValue("Manish Kumar");
  await expect(page).toHaveURL(/q=Manish(\+|%20)Kumar/);
  await expect(page.getByRole("link", { name: "Manish Kumar" })).toBeVisible();

  await page.getByRole("link", { name: "Manish Kumar" }).click();
  await expect(page).toHaveURL(new RegExp(`/people/[0-9a-f-]{36}`));
  await page.goBack();
  await expect(page.getByRole("main").getByRole("searchbox")).toHaveValue("Manish Kumar");

  await page.goto(`/t/${treeId}/search`);
  const search = page.getByRole("main").getByRole("searchbox");
  await search.click();
  await page.keyboard.type("Manish Kumar");
  await expect(search).toHaveValue("Manish Kumar");
  await expect(page).toHaveURL(/q=Manish(\+|%20)Kumar/);
});
