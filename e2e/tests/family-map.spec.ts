import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { api, createPerson, registerWithTree } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
const PLACES: [string, number, number][] = [
  ["Bhadohi", 25.39, 82.57],
  ["Kanchipuram", 12.834, 79.704],
  ["Leh", 34.15, 77.58],
  ["Shillong", 25.57, 91.88],
];

/**
 * ADR-0047: the family map shows state outlines and rivers that ship with the app. Opening it asks
 * no other site for anything, and the downloaded picture carries the outline and its credit.
 */
test("the family map has state outlines and rivers, with no outside request", async ({ page, baseURL }, info) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Mishra parivar");
  const p = await createPerson(ctx, baseURL!, treeId, "Ram", "Mishra", { sex_at_birth: "male", profile_status: "deceased" });
  const event = (title: string, latitude: number, longitude: number) =>
    api(ctx, "POST", `/trees/${treeId}/events`, { category: "pilgrimage", title, place_as_recorded: title, latitude, longitude, location_precision: "locality", participants: [{ person_id: p.id }] }, baseURL!);
  for (const [name, lat, lng] of PLACES) await event(name, lat, lng);

  const outside: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.protocol.startsWith("http") && u.origin !== new URL(baseURL!).origin) outside.push(r.url());
  });
  for (const [name, width, height] of [["phone", 390, 844], ["desktop", 1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/t/${treeId}/visualizations?chart=map`);
    const outline = page.getByTestId("map-outline");
    await expect(outline.locator("[data-layer=india]")).toHaveAttribute("d", /^M/);
    if (width > 1000) await expect(outline.getByText("Rajasthan")).toBeVisible();
    await expect(page.getByRole("button", { name: /Bhadohi/ })).toBeVisible();
    await expect(page.getByText(/Not for legal use/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.locator("figure").screenshot({ path: info.outputPath(`map-${name}.png`) });
  }
  const scan = await new AxeBuilder({ page }).withTags(WCAG).include("figure").analyze();
  expect(scan.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);

  const [svg] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download SVG" }).click()]);
  const markup = await readFile((await svg.path())!, "utf8");
  expect(markup).toMatch(/d="M[^"]+"[^>]*data-layer="india"/);
  expect(markup).toContain("Natural Earth");
  const [png] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PNG" }).click()]);
  await png.saveAs(info.outputPath("family-map-download.png"));
  expect((await readFile((await png.path())!)).length).toBeGreaterThan(20_000);

  expect(outside).toEqual([]);
});

test("a single village, and a family abroad, are drawn with land around them", async ({ page, baseURL }, info) => {
  const ctx = page.context();
  for (const [name, place, latitude, longitude, state] of [["village", "Bhadohi", 25.39, 82.57, "Uttar Pradesh"], ["abroad", "Port Louis", -20.16, 57.5, null]] as const) {
    const { treeId } = await registerWithTree(ctx, baseURL!, `${place} parivar`);
    const p = await createPerson(ctx, baseURL!, treeId, "Sita", "Devi", { sex_at_birth: "female", profile_status: "deceased" });
    await api(ctx, "POST", `/trees/${treeId}/events`, { category: "pilgrimage", title: "Home", place_as_recorded: place, latitude, longitude, location_precision: "locality", participants: [{ person_id: p.id }] }, baseURL!);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/t/${treeId}/visualizations?chart=map`);
    const outline = page.getByTestId("map-outline");
    await expect(outline).toBeAttached();
    if (state) await expect(outline.getByText(state)).toBeVisible();
    await expect(page.getByRole("button", { name: new RegExp(place) })).toBeVisible();
    await page.locator("figure").screenshot({ path: info.outputPath(`${name}.png`) });
  }
});

test("the root person has one colour in the fan and its legend", async ({ page, baseURL }, info) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Joshi parivar");
  const make = (n: string, sex: string) => createPerson(ctx, baseURL!, treeId, n, "Joshi", { sex_at_birth: sex, profile_status: "deceased" });
  const [me, father, mother] = [await make("Asha", "female"), await make("Mohan", "male"), await make("Kamla", "female")];
  for (const parent of [father, mother]) await api(ctx, "POST", `/trees/${treeId}/relationships`, { person_a_id: parent.id, person_b_id: me.id, type: "biological_parent" }, baseURL!);
  await page.goto(`/t/${treeId}/visualizations?chart=fan&root=${me.id}`);
  const root = page.locator('[data-slot="1"] > path').first();
  await expect(root).toBeVisible();
  const swatch = page.getByRole("list", { name: "Legend" }).getByRole("listitem").filter({ hasText: "Root person" }).locator("span").first();
  expect(await swatch.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(await root.evaluate((e) => getComputedStyle(e).fill));
  await page.screenshot({ path: info.outputPath("fan.png") });
});
