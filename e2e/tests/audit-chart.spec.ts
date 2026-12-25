import { expect, test, type Browser, type BrowserContext, type CDPSession, type Locator, type Page } from "@playwright/test";
import { api, createPerson, registerVerified, registerWithTree, uniqueEmail } from "./helpers";

/**
 * UX audit of 25 December 2026, the family tree and the charts (items 9–13, 29–38, 53, 64). Each test
 * names the items it proves. Touch is real: gestures go through the browser's own touch pipeline.
 */
const BASE = { owner: null as BrowserContext | null, treeId: "", ids: {} as Record<string, string> };
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" as const };

const born = (year: number) => ({ birth: { date: { precision: "exact", year, month: 7, day: 14 } } });
test.beforeAll(async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ baseURL });
  const { treeId } = await registerWithTree(ctx, baseURL!, "Kulkarni parivar", "Asha Kulkarni");
  const add = async (given: string, sex: string, status: string, year?: number) => {
    BASE.ids[given] = (await createPerson(ctx, baseURL!, treeId, given, "Kulkarni", { sex_at_birth: sex, profile_status: status, ...(year ? born(year) : {}) })).id;
  };
  for (const [n, sex, status, year] of [
    ["Govind", "male", "deceased", 1915], ["Sharada", "female", "deceased", 1921],
    ["Mohan", "male", "deceased", 1948], ["Meera", "female", "living", 1953],
    ["Asha", "female", "living", 1980], ["Nikhil", "male", "living", 1984], ["Rohan", "male", "unknown"],
    ["Tara", "female", "living", 2008], ["Vasant", "male", "living", 1951], ["Leela", "female", "living", 1957],
    ["Arun", "male", "living", 1939], ["Bina", "female", "living", 1941], ["Chetan", "male", "living", 1944],
    // a small family of their own: father, mother, two children and one grandfather
    ["Harish", "male", "deceased", 1930], ["Suresh", "male", "living", 1958], ["Kamala", "female", "living", 1962], ["Ila", "female", "living", 1988], ["Dev", "male", "living", 1992],
  ] as [string, string, string, number?][]) await add(n, sex, status, year);
  const parent = (a: string, b: string) => api(ctx, "POST", `/trees/${treeId}/relationships`, { type: "biological_parent", person_a_id: BASE.ids[a], person_b_id: BASE.ids[b] }, baseURL!);
  for (const [a, b] of [["Govind", "Mohan"], ["Sharada", "Mohan"], ["Govind", "Vasant"], ["Govind", "Leela"], ["Mohan", "Asha"], ["Meera", "Asha"], ["Mohan", "Nikhil"], ["Meera", "Nikhil"], ["Asha", "Tara"], ["Rohan", "Tara"], ["Govind", "Arun"], ["Govind", "Bina"], ["Govind", "Chetan"], ["Harish", "Suresh"], ["Suresh", "Ila"], ["Kamala", "Ila"], ["Suresh", "Dev"], ["Kamala", "Dev"]]) await parent(a, b);
  // the same two calls as "This is me" makes for an owner
  const claim = await api<{ id: string }>(ctx, "POST", `/trees/${treeId}/people/${BASE.ids.Asha}/claims`, { message: null }, baseURL!);
  await api(ctx, "POST", `/trees/${treeId}/claims/${claim.id}/approve`, { note: null }, baseURL!);
  BASE.owner = ctx;
  BASE.treeId = treeId;
});
test.afterAll(async () => BASE.owner?.close());

async function open(browser: Browser, baseURL: string, path: string, options: Parameters<Browser["newContext"]>[0] = {}) {
  const ctx = await browser.newContext({ baseURL, storageState: await BASE.owner!.storageState(), ...options });
  const page = await ctx.newPage();
  await page.goto(`/t/${BASE.treeId}${path}`);
  return { ctx, page };
}
const chartOf = (page: Page) => page.getByRole("group", { name: "Family tree chart" });
const card = (page: Page, given: string) => page.locator(`svg [data-person="${BASE.ids[given]}"]`);
const scaleOf = async (chart: Locator) => Number(/scale\(([\d.]+)/.exec((await chart.locator("> g").first().getAttribute("transform")) ?? "")?.[1]);
const middle = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, ...{ w: b.width, h: b.height } };
};
const touch = (cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", points: [number, number][]) =>
  cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
/** A place on the chart with nobody and no button under it. */
const emptySpot = (page: Page) =>
  page.evaluate(() => {
    const svg = document.querySelector('svg[role="group"]')!;
    const b = svg.getBoundingClientRect();
    for (let y = b.top + 12; y < Math.min(b.bottom, innerHeight - 80); y += 14)
      for (let x = b.left + 40; x < b.right - 70; x += 14) if (document.elementFromPoint(x, y) === svg) return { x, y };
    throw new Error("the chart has no empty space");
  });

test("items 9, 13, 30, 34, 35: desktop opens readable on the reader, with one search and a drawn key", async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, "/tree", { viewport: { width: 1440, height: 900 } });
  const chart = chartOf(page);
  await expect(card(page, "Asha")).toBeInViewport({ ratio: 1 });
  expect(await scaleOf(chart)).toBeGreaterThanOrEqual(0.85);
  const at = await middle(card(page, "Asha"));
  const frame = await middle(chart);
  expect(Math.abs(at.x - frame.x)).toBeLessThan(frame.w / 3);
  // item 13: relation to the reader, one status mark, ♂/♀ sign
  await expect(card(page, "Mohan").locator("[data-relation]")).toHaveText(/father/i);
  await expect(card(page, "Mohan").locator("[data-status]")).toHaveAttribute("data-status", "deceased");
  await expect(card(page, "Asha").locator("[data-status]")).toHaveAttribute("data-status", "living");
  const paint = (given: string) => card(page, given).locator("[data-status]").evaluate((e) => e.outerHTML.match(/#[0-9a-f]{6}/gi)?.[0]);
  expect([await paint("Asha"), await paint("Mohan")]).toEqual(["#22643a", "#6b5a4a"]);
  // item 30: one box to find a person (the header's own search aside), three round controls on the chart
  await expect(page.locator("main").getByRole("searchbox").or(page.locator("main").getByRole("combobox"))).toHaveCount(1);
  await expect(page.getByRole("toolbar", { name: "Chart controls" }).getByRole("button")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Move view left" })).toBeVisible(); // WCAG 2.5.7, with a mouse
  // item 34: the keyboard brings the card up to a readable size, with a ring
  for (let i = 0; i < 6; i++) await page.getByRole("button", { name: "Zoom out" }).click();
  expect(await scaleOf(chart)).toBeLessThan(0.5);
  await page.getByRole("button", { name: "Zoom out" }).focus();
  await chart.locator('[data-node][tabindex="0"]').focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => scaleOf(chart)).toBeGreaterThanOrEqual(0.85);
  const ring = page.locator("[data-node]:focus [data-focus-ring]");
  expect(await ring.evaluate((e) => getComputedStyle(e).stroke)).not.toMatch(/none|rgba\(0, 0, 0, 0\)|transparent/);
  // item 35: the key shows each mark drawn, not described
  await expect(page.locator("main").getByText("Passed away", { exact: true }).first()).toBeVisible();
  expect(await page.locator("[data-line-key] svg, [data-more-key] svg").count()).toBeGreaterThan(4);
  await page.goto(`/t/${BASE.treeId}/tree?dir=complete`);
  await expect(card(page, "Rohan").locator("[data-status]")).toHaveAttribute("data-status", "unknown");
  await ctx.close();
});

test("items 31, 32, 33: details beside the chart stay under the header and Escape returns to the card", async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, "/tree", { viewport: { width: 1280, height: 640 } });
  await card(page, "Mohan").click();
  const panel = page.getByRole("complementary").filter({ has: page.getByRole("heading", { name: "Mohan Kulkarni" }) });
  await expect(panel).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 140)); // the chart is still on screen
  const header = (await page.locator("header").first().boundingBox())!;
  await expect.poll(async () => (await panel.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(card(page, "Mohan")).toBeFocused();
  await ctx.close();
});

test("items 10, 11, 31: the tree by touch: pinch, double tap, page scrolling, view sheet, person sheet, full screen", async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, "/tree", PHONE);
  const cdp = await ctx.newCDPSession(page);
  const chart = chartOf(page);
  await expect(card(page, "Asha")).toBeInViewport({ ratio: 1 });
  const { x: cx, y: cy } = await middle(chart);

  const opening = await scaleOf(chart);
  await touch(cdp, "touchStart", [[cx - 40, cy], [cx + 40, cy]]);
  for (let d = 45; d <= 80; d += 5) await touch(cdp, "touchMove", [[cx - d, cy], [cx + d, cy]]);
  await touch(cdp, "touchEnd", []);
  await expect.poll(() => scaleOf(chart)).toBeGreaterThan(opening * 1.4);

  await page.getByRole("button", { name: "Fit to screen" }).tap();
  const fitted = await scaleOf(chart);
  const spot = await emptySpot(page);
  await page.touchscreen.tap(spot.x, spot.y);
  await page.touchscreen.tap(spot.x, spot.y);
  await expect.poll(() => scaleOf(chart)).toBeGreaterThan(fitted * 1.2);

  // one finger up the edge of the chart scrolls the page; in the middle it moves the tree
  const frame = (await chart.boundingBox())!;
  const swipe = async (x: number) => {
    const y = frame.y + frame.height / 2;
    await touch(cdp, "touchStart", [[x, y]]);
    for (let i = 1; i <= 12; i++) {
      await touch(cdp, "touchMove", [[x, y - i * 12]]);
      await page.waitForTimeout(16);
    }
    await touch(cdp, "touchEnd", []);
    await page.waitForTimeout(300);
  };
  await swipe(frame.x + frame.width / 2);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await swipe(frame.x + 8);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(60);
  await page.evaluate(() => window.scrollTo(0, 0));

  // no arrow pad on touch
  await expect(page.getByRole("button", { name: "Move view left" })).toBeHidden();

  // item 11: the view sheet
  await page.getByRole("button", { name: /^View: / }).tap();
  const views = page.getByRole("dialog");
  await expect(views.getByText("Advanced")).toBeVisible();
  await expect(views.getByText("Lineage", { exact: true })).toBeHidden();
  const done = await middle(views.getByRole("button", { name: "Done" }));
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("button")?.textContent, done)).toBe("Done");
  await views.getByRole("button", { name: "Whole family" }).tap();
  await expect(views).toHaveCount(0);
  await expect(page.getByRole("button", { name: "View: Whole family" })).toBeVisible();

  // items 31, 33: a person opens over the tree, and closing goes back to their card
  await expect(card(page, "Asha")).toBeInViewport();
  await page.getByRole("button", { name: "Centre on me" }).tap();
  await card(page, "Asha").tap();
  const sheet = page.getByRole("dialog", { name: "Asha Kulkarni" });
  await expect(sheet.getByRole("link", { name: "Edit" })).toHaveAttribute("href", new RegExp(`/people/${BASE.ids.Asha}\\?edit=1$`));
  await expect(sheet.getByRole("button", { name: "Photo" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Add relative" })).toBeVisible();
  const box = (await sheet.boundingBox())!;
  expect(box.y + box.height).toBeGreaterThan(840); // from the bottom edge, above the menu bar
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(card(page, "Asha")).toBeFocused();

  // full screen: leaves by Close and by Escape, the menu bar is covered
  await page.getByRole("button", { name: "Full screen" }).tap();
  const whole = page.getByRole("dialog", { name: "Family tree chart" });
  expect(await whole.boundingBox()).toMatchObject({ x: 0, y: 0, width: 390, height: 844 });
  await whole.getByRole("button", { name: "Close", exact: true }).tap();
  await expect(whole).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Full screen" })).toBeFocused();
  await page.getByRole("button", { name: "Full screen" }).tap();
  await page.keyboard.press("Escape");
  await expect(whole).toHaveCount(0);
  await ctx.close();
});

for (const width of [360, 390])
  for (const lang of ["en", "hi"])
    test(`item 12: a small family fits a ${width} px phone in ${lang}, in letters of 14 px or more`, async ({ browser, baseURL }) => {
      const { ctx, page } = await open(browser, baseURL!, "/people", { ...PHONE, viewport: { width, height: 780 } });
      await page.route("**/api/v1/auth/me", async (r) => {
        // the choice is this test's alone: saved on the server, it would turn the next test's page to Hindi
        if (r.request().method() !== "GET") return r.fulfill({ json: { preferred_language: lang } });
        const res = await r.fetch();
        await r.fulfill({ response: res, json: { ...(await res.json()), preferred_language: lang } });
      });
      await page.evaluate((l) => localStorage.setItem("vsh_lang", l), lang);
      await page.goto(`/t/${BASE.treeId}/tree/${BASE.ids.Ila}?view=family`);
      const view = page.locator("main section").filter({ has: page.locator(`[data-person="${BASE.ids.Suresh}"]`) });
      await expect(view.locator(`[data-person="${BASE.ids.Kamala}"]`)).toBeInViewport({ ratio: 1 });
      await expect(view.locator(`[data-person="${BASE.ids.Suresh}"]`)).toBeInViewport({ ratio: 1 });
      const room = await view.evaluate((e) => ({ over: e.scrollWidth - e.clientWidth, page: document.documentElement.scrollWidth - innerWidth }));
      expect(room).toEqual({ over: 0, page: 0 });
      const sizes = await view.locator("[data-person] span").evaluateAll((all) => all.filter((e) => e.children.length === 0 && e.textContent!.trim() && !e.closest("[aria-hidden]")).map((e) => parseFloat(getComputedStyle(e).fontSize)));
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14);
      // a larger family scrolls instead of shrinking to nothing, and its faded edge says so
      await expect(page.locator("[data-more]")).toHaveCount(0);
      await page.goto(`/t/${BASE.treeId}/tree/${BASE.ids.Govind}?view=family`);
      await expect(page.locator(`[data-person="${BASE.ids.Govind}"]`).first()).toBeInViewport({ ratio: 1 });
      await expect(page.locator("[data-more]").first()).toBeVisible();
      await ctx.close();
    });

test("items 37, 38: a phone shows the chart first and keeps its options in a sheet", async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, "/visualizations", PHONE);
  const fan = page.getByRole("group", { name: "Fan chart" });
  // the chart's frame is all on the first screen; a fan of three generations or more opens on its middle,
  // in letters that can be read, and moves sideways inside the frame
  await expect(fan.locator("xpath=..")).toBeInViewport({ ratio: 1 });
  await expect(fan.getByRole("button", { name: /^Asha Kulkarni/ })).toBeInViewport({ ratio: 1 }); // starts with the reader
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await expect(page.getByLabel("Colour by")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/double-click|Shift\+Enter/i, { useInnerText: true });
  await page.getByRole("button", { name: "Chart options" }).tap();
  await page.getByRole("dialog").getByLabel("Colour by").selectOption("living");
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).tap();
  await expect(fan.locator('[data-slot="2"] path').first()).toHaveAttribute("fill", "#6b5a4a");
  await fan.getByRole("button", { name: /^Mohan Kulkarni/ }).tap();
  await expect(page.getByRole("dialog", { name: "Mohan Kulkarni" })).toBeVisible();
  await page.keyboard.press("Escape");
  // whole lives fit across the screen
  await page.goto(`/t/${BASE.treeId}/visualizations?chart=lifespan`);
  const lives = page.getByRole("group", { name: "Lifespans" });
  await expect(lives).toBeVisible();
  expect(await lives.evaluate((e) => e.parentElement!.scrollWidth - e.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
  await ctx.close();
});

test("items 29, 53, 64: a new relative is asked once who they are, and an empty tree says what to do", async ({ browser, baseURL }) => {
  const owner = await browser.newContext({ baseURL });
  const { treeId } = await registerWithTree(owner, baseURL!, "Naya parivar");
  const viewerEmail = uniqueEmail("viewer");
  const invite = await api<{ invite_url: string }>(owner, "POST", `/trees/${treeId}/invitations`, { email: viewerEmail, roles: ["VIEWER"], send_email: false }, baseURL!);
  const token = new URL(invite.invite_url).pathname.split("/").pop()!;
  const viewer = await browser.newContext({ baseURL });
  await registerVerified(viewer, baseURL!, viewerEmail, "Tara");
  await api(viewer, "POST", `/invitations/${token}/accept`, {}, baseURL!);

  const mine = await owner.newPage();
  await mine.goto(`/t/${treeId}/tree`);
  await expect(mine.getByRole("link", { name: "Add the first person" })).toHaveAttribute("href", `/t/${treeId}/people/new`);
  await expect(mine.getByText(/person shown|Show fewer/)).toHaveCount(0);
  const theirs = await viewer.newPage();
  await theirs.goto(`/t/${treeId}/tree`);
  await expect(theirs.getByText(/Nobody has been added yet/)).toBeVisible();
  await expect(theirs.getByRole("link", { name: "Add the first person" })).toHaveCount(0);

  const tara = await createPerson(owner, baseURL!, treeId, "Tara", "Naya", { sex_at_birth: "female", profile_status: "living" });
  const mother = await createPerson(owner, baseURL!, treeId, "Gita", "Naya", { sex_at_birth: "female", profile_status: "living" });
  await api(owner, "POST", `/trees/${treeId}/relationships`, { type: "biological_parent", person_a_id: mother.id, person_b_id: tara.id }, baseURL!);
  const asked: string[] = [];
  theirs.on("request", (r) => asked.push(new URL(r.url()).pathname + new URL(r.url()).search));
  await theirs.goto(`/t/${treeId}/tree`);
  const question = theirs.getByRole("region", { name: "Which one is you?" });
  await expect(question).toBeVisible();
  expect(asked.some((u) => u.endsWith("/start-person"))).toBe(true);
  expect(asked.filter((u) => /\/people\?/.test(u)), "the people of the tree are not downloaded").toEqual([]);
  // a viewer sees no way to change anybody
  await theirs.locator(`svg [data-person="${mother.id}"]`).click();
  const panel = theirs.getByRole("complementary").filter({ hasText: "Gita Naya" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("link", { name: "Edit" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: /Photo|Add relative/ })).toHaveCount(0);
  await theirs.keyboard.press("Escape");
  // "find me" sends the same request as "This is me" on a profile; then the question is gone
  await question.getByRole("button", { name: "Find me" }).click();
  const dialog = theirs.getByRole("dialog", { name: "Which one is you?" });
  await dialog.getByRole("combobox", { name: "Your name in the tree" }).fill("Tara");
  await theirs.getByRole("option", { name: /Tara Naya/ }).click();
  await dialog.getByRole("button", { name: "This is me" }).click();
  await expect(dialog.getByRole("status")).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).last().click();
  await expect(question).toHaveCount(0);
  const claims = await api<{ status: string; person_id: string }[]>(owner, "GET", `/trees/${treeId}/claims`, undefined, baseURL!);
  expect(claims.map((c) => [c.person_id, c.status])).toEqual([[tara.id, "requested"]]);
  await owner.close();
  await viewer.close();
});
