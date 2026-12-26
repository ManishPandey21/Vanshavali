import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { api, createPerson, registerWithTree } from "./helpers";

/**
 * A film of a family (ADR-0051, ADR-0052), through the real SPA and API: careful with living people and
 * children unless a privacy manager asks for more, says what it left out and how long it is kept, and
 * is withdrawn when someone in it is permanently deleted.
 * Stub renderer unless VSH_E2E_RENDER_BACKEND=hyperframes (then a real film is made).
 */
test("a film is careful by default, says what it left out, and is withdrawn after a deletion", async ({ context, page, baseURL }) => {
  test.setTimeout(240_000);
  const { treeId } = await registerWithTree(context, baseURL!, "Sharma parivar");
  const year = new Date().getUTCFullYear();
  const person = (name: string, status: "deceased" | "living", born: number) =>
    createPerson(context, baseURL!, treeId, name, "Sharma", { profile_status: status, sex_at_birth: "male", birth: { date: { precision: "year_only", year: born } } });
  const mohan = await person("Mohan", "deceased", 1930);
  const ravi = await person("Ravi", "living", 1975);
  const child = await person("Chintu", "living", year - 6);
  for (const [a, b] of [[mohan, ravi], [ravi, child]])
    await api(context, "POST", `/trees/${treeId}/relationships`, { person_a_id: a.id, person_b_id: b.id, type: "biological_parent" }, baseURL!);

  const real = process.env.VSH_E2E_RENDER_BACKEND === "hyperframes";
  await page.goto(`/t/${treeId}/visualizations?chart=lifespan`);
  const panel = page.getByRole("region", { name: "Animated video" });
  await expect(panel.getByRole("checkbox", { name: "Include children under 18" })).not.toBeChecked();
  await expect(panel).toContainText("cannot be called back");
  await panel.getByLabel("Language").selectOption("hi");
  await panel.getByLabel("Make").selectOption("mp4");
  await panel.getByRole("button", { name: "Create video" }).click();
  const film = panel.getByRole("list", { name: "Your recent exports" }).getByRole("listitem").first();
  await expect(film.getByRole("img")).toBeVisible({ timeout: 180_000 });
  await expect(film).toContainText("1 child under 18 is left out");
  await expect(film).toContainText("Kept here until");
  const saved = page.waitForEvent("download");
  await film.getByRole("button", { name: "Download MP4" }).click();
  expect((await saved).suggestedFilename()).toMatch(/\.mp4$/);
  if (real) await page.screenshot({ path: "test-results/family-film-panel.png", fullPage: true });

  const axe = await new AxeBuilder({ page }).include("section[aria-labelledby='anim-lifespan']").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);

  // someone in the film is permanently deleted: the film goes too
  await api(context, "DELETE", `/trees/${treeId}/people/${mohan.id}`, undefined, baseURL!);
  await api(context, "POST", `/trees/${treeId}/people/${mohan.id}/erase`, { confirm: true, reason: "family request" }, baseURL!);
  await page.reload();
  await expect(film).toContainText("Removed, because someone or something in it was deleted");
  await expect(film.getByRole("img")).toHaveCount(0);
  await expect(film.getByRole("button", { name: "Download MP4" })).toHaveCount(0);

  // on a phone the panel fits the screen
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(panel).toBeVisible();
  const box = (await panel.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(375);
});
