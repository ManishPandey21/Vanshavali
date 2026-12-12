import { expect, test } from "@playwright/test";
import { api, createPerson, registerWithTree } from "./helpers";

test("complete family keeps eight generations, couples and saved arrangements coherent", async ({ page, context, baseURL }) => {
  test.setTimeout(240_000);
  const { treeId } = await registerWithTree(context, baseURL!, "Synthetic layout family");
  const person = async (name: string) => (await createPerson(context, baseURL!, treeId, name, "Example", { profile_status: "deceased" })).id;
  const link = (a: string, b: string, type: string) => api(context, "POST", `/trees/${treeId}/relationships`, { person_a_id: a, person_b_id: b, type }, baseURL);
  const levels: string[][][] = [];
  for (let generation = 0; generation < 7; generation++) {
    const pairs: string[][] = [];
    for (let j = 0; j < (generation ? 7 : 1); j++) {
      const a = await person(`Generation ${generation} relative ${j}`);
      const b = await person(`Generation ${generation} partner ${j}`);
      await link(a, b, "spouse");
      if (generation) for (const parent of levels[generation - 1][j % levels[generation - 1].length]) await link(parent, a, "biological_parent");
      pairs.push([a, b]);
    }
    levels.push(pairs);
  }
  for (let j = 0; j < 25; j++) {
    const child = await person(`Generation 7 child ${j}`);
    for (const parent of levels[6][j % 7]) await link(parent, child, "biological_parent");
  }
  const other = [await person("Separate relative"), await person("Separate partner")];
  await link(other[0], other[1], "spouse");
  const me = await api<{ id: string }>(context, "GET", "/auth/me", undefined, baseURL);
  const legacyKey = `vsh-layout:${me.id}:${treeId}:full:all:all`;
  await page.goto(`/t/${treeId}`);
  await page.evaluate(({ key, id }) => localStorage.setItem(key, JSON.stringify({ [id]: { x: 50000, y: 9000 } })), { key: legacyKey, id: levels[0][0][0] });
  await page.goto(`/t/${treeId}/tree/${levels[0][0][0]}?dir=complete`);
  await expect(page.getByTestId("family-status")).toHaveAttribute("data-status", "complete");
  await expect(page.getByTestId("family-status")).toContainText("113 people");
  await expect(page.getByTestId("family-status")).toContainText("8 generations");
  await expect(page.getByTestId("family-status")).toContainText("2 separate groups");
  const chart = page.getByRole("group", { name: "Family tree chart" });
  await expect(chart.locator("[data-node]")).toHaveCount(113);
  const coordinates = () => chart.locator("[data-node]").evaluateAll((cards) => Object.fromEntries(cards.map((card) => {
    const [x, y] = card.getAttribute("transform")!.match(/-?[\d.]+/g)!.map(Number);
    return [card.getAttribute("data-id")!, { x, y }];
  })));
  const original = await coordinates();
  for (let gen = 0; gen < levels.length; gen++) for (const [a, b] of levels[gen]) {
    expect(original[a].y).toBe(original[b].y);
    expect(original[a].y).toBe(gen * 132);
    expect(Math.abs(original[a].x - original[b].x)).toBe(208);
  }
  const all = Object.values(original);
  for (const a of all) for (const b of all) if (a !== b && a.y === b.y) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(208 - 0.001);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), legacyKey)).toEqual({ [levels[0][0][0]]: { x: 50000, y: 9000 } });
  const [a, b] = levels[3][0];
  await page.getByRole("button", { name: "Arrange cards", exact: true }).click();
  await chart.locator(`[data-id="${a}"]`).focus();
  await page.keyboard.press("Alt+ArrowUp");
  expect((await coordinates())[a].y).toBe(original[a].y);
  for (let i = 0; i < 35; i++) await page.keyboard.press("Alt+ArrowRight");
  const moved = await coordinates();
  expect(moved[a].y).toBe(original[a].y);
  expect(moved[b].x - moved[a].x).toBe(original[b].x - original[a].x);
  expect(moved[a].x).not.toBe(original[a].x);
  await page.reload();
  await expect(page.getByTestId("family-status")).toHaveAttribute("data-status", "complete");
  expect((await coordinates())[a]).toEqual(moved[a]);
  await page.getByRole("button", { name: "Arrange cards", exact: true }).click();
  await page.getByRole("button", { name: "Reset automatic layout", exact: true }).click();
  expect(await coordinates()).toEqual(original);
  await page.getByRole("button", { name: "Arrange cards", exact: true }).click();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.getByRole("button", { name: "Reset view", exact: true }).click();
    if (process.env.VSH_E2E_SHOTS) await page.screenshot({ path: `${process.env.VSH_E2E_SHOTS}/family-readable-${width}.png`, fullPage: true });
    await page.getByRole("button", { name: "Fit to screen", exact: true }).click();
    if (process.env.VSH_E2E_SHOTS) await page.screenshot({ path: `${process.env.VSH_E2E_SHOTS}/family-overview-${width}.png`, fullPage: true });
    await test.info().attach(`complete-layout-${width}`, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  }
  await page.goto(`/t/${treeId}/tree/${levels[0][0][0]}?dir=connected`);
  await expect(page.getByTestId("family-status")).toContainText("111 people");
  await expect(chart.locator("[data-node]")).toHaveCount(111);
});
