import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { api, createPerson, registerVerified, registerWithTree, uniqueEmail } from "./helpers";

/**
 * The tree as a new family meets it on a phone, in English and Hindi: a brother is a child of the
 * recorded parents, the chart is dragged from anywhere, opens readable and whole, and nothing on a
 * card is cut. Touch is real: gestures go through the browser's own touch pipeline.
 */
type Lang = "en" | "hi";
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" as const };

interface Family { owner: BrowserContext; treeId: string; ids: Record<string, string> }
type Row = [given: string, sex: "male" | "female", status: string, year?: number];

async function build(browser: Browser, base: string, name: string, people: Row[], parents: [string, string][], couples: [string, string][], me?: string): Promise<Family> {
  const owner = await browser.newContext({ baseURL: base });
  const { treeId } = await registerWithTree(owner, base, name);
  const ids: Record<string, string> = {};
  for (const [given, sex, status, year] of people)
    ids[given] = (await createPerson(owner, base, treeId, given, "Joshi", { sex_at_birth: sex, profile_status: status, ...(year ? { birth: { date: { precision: "year_only", year } } } : {}) })).id;
  const rel = (type: string, a: string, b: string) => api(owner, "POST", `/trees/${treeId}/relationships`, { type, person_a_id: ids[a], person_b_id: ids[b] }, base);
  for (const [a, b] of couples) await rel("spouse", a, b);
  for (const [a, b] of parents) await rel("biological_parent", a, b);
  if (me) {
    const claim = await api<{ id: string }>(owner, "POST", `/trees/${treeId}/people/${ids[me]}/claims`, { message: null }, base);
    await api(owner, "POST", `/trees/${treeId}/claims/${claim.id}/approve`, { note: null }, base);
  }
  return { owner, treeId, ids };
}

let small: Family;
let large: Family;
test.beforeAll(async ({ browser, baseURL }) => {
  small = await build(browser, baseURL!, "Joshi parivar",
    [["Mohan", "male", "deceased", 1920], ["Sita", "female", "deceased", 1925], ["Rekha", "female", "living"], ["Dinesh", "male", "living"], ["Kavya", "female", "living"], ["Subramaniam", "male", "deceased", 1948]],
    [["Mohan", "Rekha"], ["Sita", "Rekha"], ["Mohan", "Subramaniam"], ["Sita", "Subramaniam"], ["Dinesh", "Kavya"], ["Rekha", "Kavya"]],
    [["Mohan", "Sita"], ["Dinesh", "Rekha"]], "Rekha");
  // three generations with a row of nine: far too wide to be shown whole on a phone
  const kids = Array.from({ length: 9 }, (_, i) => `Kid${i + 1}`);
  large = await build(browser, baseURL!, "Bada parivar",
    [["Hari", "male", "deceased", 1900], ["Kamala", "female", "deceased", 1905], ...kids.map((k, i): Row => [k, i % 2 ? "female" : "male", "deceased", 1925 + i]), ["Wife1", "female", "deceased", 1930], ["Grand1", "male", "deceased", 1950], ["Grand2", "female", "deceased", 1952]],
    [...kids.flatMap((k): [string, string][] => [["Hari", k], ["Kamala", k]]), ["Kid1", "Grand1"], ["Wife1", "Grand1"], ["Kid1", "Grand2"], ["Wife1", "Grand2"]],
    [["Hari", "Kamala"], ["Kid1", "Wife1"]]);
});
test.afterAll(async () => {
  await small?.owner.close();
  await large?.owner.close();
});

async function open(browser: Browser, base: string, f: Family, path: string, lang: Lang, over: object = {}, text = "normal") {
  const ctx = await browser.newContext({ ...PHONE, ...over, baseURL: base, storageState: await f.owner.storageState() });
  await ctx.addInitScript(([l, z]) => {
    localStorage.setItem("vsh_lang", l);
    localStorage.setItem("vsh_text", z);
  }, [lang, text]);
  const page = await ctx.newPage();
  await page.goto(`/t/${f.treeId}${path}`);
  return { ctx, page };
}
const chartOf = (page: Page) => page.locator("svg[role=group]");
const card = (page: Page, f: Family, given: string) => page.locator(`svg [data-person="${f.ids[given]}"]`);
/** The card itself, without the room its controls keep around it. */
const paper = (page: Page, f: Family, given: string) => box(card(page, f, given).locator("> rect").first());
const transform = async (page: Page) => (await chartOf(page).locator("> g").first().getAttribute("transform")) ?? "";
const scaleOf = async (page: Page) => Number(/scale\(([\d.]+)/.exec(await transform(page))![1]);
const box = async (l: Locator) => (await l.boundingBox())!;
const whole = (b: { x: number; y: number; width: number; height: number }, c: typeof b) => b.x >= c.x - 1 && b.y >= c.y - 1 && b.x + b.width <= c.x + c.width + 1 && b.y + b.height <= c.y + c.height + 1;

/** Fingers from one set of places to another, in twelve steps. */
async function gesture(page: Page, from: [number, number][], to: [number, number][]) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at: number[][]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at.map(([x, y], id) => ({ x, y, id })) });
  await send("touchStart", from);
  for (let i = 1; i <= 12; i++) await send("touchMove", from.map(([x, y], n) => [x + ((to[n][0] - x) * i) / 12, y + ((to[n][1] - y) * i) / 12]));
  await send("touchEnd", []);
}

test("the chart moves when dragged or pinched from a card, and a tap still opens the person", async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, large, "/tree?dir=complete", "en");
  const hari = card(page, large, "Hari");
  await expect(hari).toBeVisible();
  await page.waitForTimeout(500);
  const from = await paper(page, large, "Hari");
  const at: [number, number] = [from.x + from.width / 2, from.y + from.height / 2];
  await gesture(page, [at], [[at[0] + 40, at[1] + 70]]);
  await expect.poll(async () => Math.round((await paper(page, large, "Hari")).x - from.x)).toBe(40);
  const now = await paper(page, large, "Hari");
  expect(Math.round(now.y - from.y)).toBe(70);
  await expect(page).not.toHaveURL(/person=/);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const k = await scaleOf(page);
  const c: [number, number] = [now.x + now.width / 2, now.y + now.height / 2];
  await gesture(page, [[c[0] - 20, c[1]], [c[0] + 20, c[1]]], [[c[0] - 45, c[1]], [c[0] + 45, c[1]]]);
  await expect.poll(() => scaleOf(page)).toBeGreaterThan(k * 1.3);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const last = await paper(page, large, "Hari");
  const cdp = await ctx.newCDPSession(page);
  const [x, y] = [last.x + last.width / 2, last.y + last.height / 2];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 3, y: y + 2 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(page.getByRole("dialog")).toContainText("Hari Joshi");
  await ctx.close();
});

test("a small family opens whole and readable; a wide one opens on a whole couple", async ({ browser, baseURL }) => {
  for (const lang of ["en", "hi"] as const) {
    const a = await open(browser, baseURL!, small, "/tree?dir=complete", lang);
    await expect(card(a.page, small, "Rekha")).toBeVisible();
    await a.page.waitForTimeout(500);
    expect(await scaleOf(a.page)).toBeGreaterThanOrEqual(0.5);
    const frame = await box(chartOf(a.page));
    for (const who of ["Mohan", "Sita", "Rekha", "Dinesh", "Kavya", "Subramaniam"]) expect(whole(await paper(a.page, small, who), frame), who).toBe(true);
    await a.ctx.close();

    const b = await open(browser, baseURL!, large, "/tree?dir=complete", lang);
    await expect(b.page.locator("svg [data-person]").first()).toBeVisible();
    await b.page.waitForTimeout(500);
    expect(await scaleOf(b.page)).toBeGreaterThanOrEqual(0.6);
    const view = await box(chartOf(b.page));
    const seen: string[] = [];
    for (const who of Object.keys(large.ids)) if ((await card(b.page, large, who).count()) && whole(await paper(b.page, large, who), view)) seen.push(who);
    expect(seen.length, seen.join()).toBeGreaterThanOrEqual(3);
    expect(seen.includes("Hari") && seen.includes("Kamala") || seen.includes("Kid1") && seen.includes("Wife1"), seen.join()).toBe(true);
    await b.ctx.close();
  }
});

test("zoomed out, names stay on a small family's cards and branch names never lie on a card", async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, large, "/tree?dir=complete", "en");
  await expect(page.locator("svg [data-person]").first()).toBeVisible();
  await page.waitForTimeout(400);
  const out = page.getByRole("button", { name: "Zoom out" });
  while ((await scaleOf(page)) > 0.45) await out.click();
  expect(await page.locator("svg [data-person] text").allTextContents()).toEqual(expect.arrayContaining([expect.stringContaining("Hari")]));
  while ((await scaleOf(page)) > 0.25) await out.click();
  await expect(page.locator("[data-branch-names] g").first()).toBeVisible();
  await page.waitForTimeout(300); // the last step of the zoom is drawn
  // both in one look, so they belong to the same drawing
  const [labels, cards] = await page.evaluate(() =>
    ["[data-branch-names] g rect", "svg [data-person] > rect:first-of-type"].map((sel) =>
      [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, r: r.right, b: r.bottom })),
    ),
  );
  expect(labels.length).toBeGreaterThan(0);
  expect(cards.length).toBeGreaterThan(5);
  const hit = (p: (typeof labels)[0], q: typeof p) => p.x < q.r - 1 && q.x < p.r - 1 && p.y < q.b - 1 && q.y < p.b - 1;
  labels.forEach((l, i) => {
    expect(cards.some((c) => hit(l, c)), `label ${i} on a card`).toBe(false);
    expect(labels.some((m, j) => j !== i && hit(l, m)), `label ${i} on a label`).toBe(false);
  });
  await ctx.close();
});

test("search in the tree says who each match is, in one request, and each view explains itself", async ({ browser, baseURL }) => {
  for (const lang of ["en", "hi"] as const) {
    const { ctx, page } = await open(browser, baseURL!, large, "/tree?dir=complete", lang);
    await expect(page.locator("svg [data-person]").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    // the six views, each with its line
    await page.getByRole("button", { name: lang === "en" ? /^View:/ : /^दृश्य:/ }).click();
    const hints = page.getByRole("dialog").locator('[id$="-hint"]');
    await expect(hints).toHaveCount(6);
    for (const h of await hints.allTextContents()) expect(h.trim().length).toBeGreaterThan(10);
    await expect(hints.first()).toHaveText(lang === "en" ? /^[A-Z]/ : /[ऀ-ॿ]/);
    await page.keyboard.press("Escape");

    let asked = 0;
    page.on("request", (r) => void (r.url().endsWith("/people-context") && asked++));
    const find = page.locator('input[type="search"]').last();
    if (!(await find.isVisible())) await page.locator("button:has(svg.lucide-search)").last().click();
    await find.pressSequentially("Kid", { delay: 40 });
    await expect(page.getByRole("option").first()).toContainText("Hari Joshi");
    await page.waitForLoadState("networkidle");
    expect(asked).toBe(1);
    // the number of matches is said aloud, the arrow keys reach them, and "nobody" is said too
    await expect(page.getByRole("status").filter({ hasText: "8" }).first()).toBeAttached();
    await find.press("ArrowDown");
    await expect(find).toHaveAttribute("aria-activedescendant", (await page.getByRole("option").first().getAttribute("id"))!);
    await find.fill("zzzz");
    await expect(page.getByRole("status").filter({ hasText: lang === "en" ? /Nobody/ : /नहीं/ }).first()).toBeAttached();
    await ctx.close();
  }
});

test("a husband is called husband everywhere, not spouse", async ({ browser, baseURL }) => {
  for (const [lang, word] of [["en", /husband/i], ["hi", /पति/]] as const) {
    const home = await open(browser, baseURL!, small, "", lang);
    const his = home.page.locator(`main [data-person="${small.ids.Dinesh}"]`).first();
    await expect(his.locator("[data-relation]")).toContainText(/पति|husband/i);
    await expect(his).not.toContainText("जीवनसाथी");
    await home.page.goto(`/t/${small.treeId}/relationship?from=${small.ids.Rekha}&to=${small.ids.Dinesh}`);
    await expect(home.page.locator("main")).toContainText(word);
    await expect(home.page.locator("main")).not.toContainText(/जीवनसाथी|spouse/i);
    await home.ctx.close();
  }
});

test("no line on a Home card is cut at any text size, on any phone", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  for (const lang of ["en", "hi"] as const)
    for (const text of ["normal", "large", "largest"])
      for (const width of [320, 360, 390]) {
        const { ctx, page } = await open(browser, baseURL!, small, "", lang, { viewport: { width, height: 844 } }, text);
        const cards = page.locator("main button[data-person]");
        await expect(cards.first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await expect
          .poll(() =>
            cards.evaluateAll((all) =>
              all.flatMap((b) => {
                const o = b.getBoundingClientRect();
                const leaves = [...b.querySelectorAll("span")].filter((e) => e.textContent?.trim() && !e.children.length);
                const cut = [...b.querySelectorAll("span")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible");
                const out = leaves.filter((e) => {
                  const r = document.createRange();
                  r.selectNodeContents(e);
                  const q = r.getBoundingClientRect();
                  return q.right > o.right + 0.5 || q.bottom > o.bottom + 3;
                });
                const tiny = leaves.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 14);
                return [...cut, ...out, ...tiny].map((e) => e.textContent).concat(b.textContent!.includes("…") ? ["…"] : []);
              }),
            ),
            { message: `${lang} ${text} ${width}` },
          )
          .toEqual([]);
        await ctx.close();
      }
});

test("Home shows a large family's tree before its news", async ({ browser, baseURL }) => {
  const { ctx, page } = await open(browser, baseURL!, large, "", "en");
  const tree = page.locator('section[aria-labelledby="home-family"]');
  await expect(tree).toBeVisible();
  const news = page.getByRole("region", { name: "News and dates in your family" });
  await expect(news).toBeVisible();
  expect((await box(tree)).y).toBeLessThan((await box(news)).y);
  await ctx.close();
});

test("the new tree opens at its top after the first-run setup", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ ...PHONE, viewport: { width: 390, height: 600 }, baseURL });
  await registerVerified(ctx, baseURL!, uniqueEmail("fresh"), "Kavita Joshi");
  const page = await ctx.newPage();
  await page.goto("/");
  await page.getByRole("link", { name: "Start your family tree" }).click();
  await page.getByRole("button", { name: "I understand, continue" }).click();
  await page.getByLabel("Tree name").fill("Nayi parivar");
  await page.getByRole("button", { name: "Create my private tree" }).click();
  await page.getByRole("group", { name: "Father", exact: true }).getByLabel("Given name").fill("Ravi");
  await page.getByRole("checkbox", { name: /I confirm that, when providing information about other individuals/ }).check();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("heading", { name: "Invite relatives" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 57)); // as after reading the page
  await page.getByRole("button", { name: "Go to my tree" }).click();
  await expect(page).toHaveURL(/\/t\/[^/]+\/?(\?.*)?$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await ctx.close();
});

test("a tap close to the fold control folds, and no letters are smaller than 11 px when the tree opens", async ({ browser, baseURL }) => {
  for (const [f, text] of [[small, "normal"], [small, "largest"], [large, "normal"], [large, "largest"]] as const) {
    const { ctx, page } = await open(browser, baseURL!, f, "/tree?dir=complete", "en", {}, text);
    await expect(page.locator("svg [data-person]").first()).toBeVisible();
    await page.waitForTimeout(500);
    const k = await scaleOf(page);
    const sizes = await page.locator("svg[role=group] text").evaluateAll((els) => els.filter((e) => !e.closest("[data-fold]")).map((e) => Number(e.getAttribute("font-size"))));
    expect(Math.min(...sizes) * k, `${text} at ${k}`).toBeGreaterThanOrEqual(11);
    for (const h of await page.locator("[data-hit]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((b) => ({ w: b.width, h: b.height })))) {
      expect(h.w).toBeGreaterThanOrEqual(24);
      expect(h.h).toBeGreaterThanOrEqual(43);
    }
    await expect(page.locator('svg [data-person][aria-label*="generation 0"]')).toHaveCount(0);
    await ctx.close();
  }
  const { ctx, page } = await open(browser, baseURL!, small, "/tree?dir=complete", "en");
  const fold = card(page, small, "Dinesh").locator("[data-fold]");
  await expect(fold).toBeVisible();
  await page.waitForTimeout(500);
  const disc = await box(fold.locator("rect").nth(1));
  await page.touchscreen.tap(disc.x + disc.width / 2, disc.y - 3);
  await expect(card(page, small, "Kavya")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await ctx.close();
});

test("nothing jumps while Home and the tree load", async ({ browser, baseURL }) => {
  for (const f of [small, large])
    for (const path of ["", "/tree?dir=complete"]) {
      const ctx = await browser.newContext({ ...PHONE, baseURL: baseURL!, storageState: await f.owner.storageState() });
      const page = await ctx.newPage();
      await page.addInitScript(() => {
        const w = window as unknown as { shifts: number };
        w.shifts = 0;
        new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.shifts += (e as unknown as { value: number }).value))).observe({ type: "layout-shift", buffered: true });
      });
      // the answers arrive one after another, as on a slow phone
      let n = 0;
      await page.route("**/api/v1/**", async (route) => {
        await new Promise((done) => setTimeout(done, 150 + (n++ % 5) * 120));
        await route.continue().catch(() => undefined);
      });
      await page.goto(`/t/${f.treeId}${path}`);
      await expect(page.locator("main [data-person]").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => (window as unknown as { shifts: number }).shifts), path || "home").toBeLessThan(0.1);
      await ctx.close();
    }
});

// last, because it makes the family larger
test("a brother added from the tree becomes a child of the recorded parents", async ({ browser, baseURL }) => {
  for (const [lang, given, adds, says] of [["en", "Arun", "Add brother or sister", /^Child of Mohan Joshi and Sita Joshi/], ["hi", "Varun", "भाई या बहन जोड़ें", /Mohan Joshi.*Sita Joshi/]] as const) {
    const { ctx, page } = await open(browser, baseURL!, small, `/people/new?of=${small.ids.Rekha}`, lang);
    await page.getByRole("button", { name: adds }).click();
    await expect(page.getByTestId("sibling-parents")).toHaveText(says);
    await page.getByRole("dialog").getByRole("textbox").first().fill(given);
    await page.getByRole("dialog").locator("button[type=submit]").click();
    await expect
      .poll(async () => {
        const fam = await api<{ siblings: { person: { display_name: string } | null }[] }>(small.owner, "GET", `/trees/${small.treeId}/people/${small.ids.Rekha}/family`, undefined, baseURL!);
        return fam.siblings.map((s) => s.person?.display_name).join();
      })
      .toContain(given);
    const father = await api<{ unions: { children: { person: { display_name: string } | null }[] }[] }>(small.owner, "GET", `/trees/${small.treeId}/people/${small.ids.Mohan}/family`, undefined, baseURL!);
    expect(father.unions.flatMap((u) => u.children).map((c) => c.person?.display_name).join(), "in the parents' own marriage").toContain(given);
    await ctx.close();
  }
});
