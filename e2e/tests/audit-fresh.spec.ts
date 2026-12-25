import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { api, createPerson, registerWithTree } from "./helpers";

/** Findings of the fresh audit that closed the December 2026 work. */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const speak = (ctx: BrowserContext, lang: string, baseURL: string) => api(ctx, "PATCH", "/auth/me", { preferred_language: lang }, baseURL);

for (const lang of ["en", "hi"]) {
  test(`the largest text stays inside the phone, and Aa stays reachable (${lang})`, async ({ browser, baseURL }) => {
    const ctx = await browser.newContext(PHONE);
    await ctx.addInitScript(() => localStorage.setItem("vsh_text", "largest"));
    const { treeId } = await registerWithTree(ctx, baseURL!, "Iyer Family", "Asha Iyer");
    await speak(ctx, lang, baseURL!);
    const page = await ctx.newPage();
    await page.goto("/account");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), "account at 320").toBeLessThanOrEqual(320);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ["", "/tree", "/people", "/calendar", "/search", "/reminders", "/property"]) {
        await page.goto(`/t/${treeId}${path}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-text", "largest");
        await page.waitForLoadState("networkidle"); // measured with everything on the page
        expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, window.innerWidth)), `${path} at ${width}`).toBeLessThanOrEqual(width);
      }
      await page.locator("header button[aria-expanded]").last().tap(); // the account menu holds the way back
      await expect(page.locator("header").getByRole("link", { name: lang === "en" ? "My account" : "मेरा खाता" })).toBeInViewport();
    }
    await ctx.close();
  });
}

test("relationship page answers once and in Hindi; a profile fills in the reader; the menu stays on screen", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext(PHONE);
  const { treeId } = await registerWithTree(ctx, baseURL!, "Iyer Family", "Asha Iyer");
  const { id: me } = await createPerson(ctx, baseURL!, treeId, "Asha", "Iyer");
  const father = await api<{ person: { id: string } }>(ctx, "POST", `/trees/${treeId}/people/${me}/relatives`, { relation: "parent", new_person: { profile_status: "deceased", sex_at_birth: "male", names: [{ given_name: "Ravi", surname: "Iyer" }] } }, baseURL!);
  const claim = await api<{ id: string }>(ctx, "POST", `/trees/${treeId}/people/${me}/claims`, { message: null }, baseURL!);
  await api(ctx, "POST", `/trees/${treeId}/claims/${claim.id}/approve`, { note: null }, baseURL!);
  await speak(ctx, "hi", baseURL!);
  const page = await ctx.newPage();

  await page.goto(`/t/${treeId}/people/${father.person.id}`);
  await page.locator("main button[aria-expanded]:has(svg)").first().tap();
  const link = page.locator('a[href*="/relationship?"]');
  const box = (await link.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await link.tap();
  // both people are known: the answer, not another question
  const answer = page.locator("section[aria-labelledby=rel-result]");
  await expect(answer).toBeVisible();
  await expect(answer).not.toContainText(/generation|father/i);
  await ctx.close();
});

test("a part that fails says so; without a connection the reader is told and keeps the menus", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext(PHONE);
  const { treeId } = await registerWithTree(ctx, baseURL!, "Iyer Family", "Asha Iyer");
  const { id } = await createPerson(ctx, baseURL!, treeId, "Asha", "Iyer");
  const page = await ctx.newPage();

  let calls = 0;
  await page.route("**/calendar-feed*", (r) => (calls++, r.fulfill({ status: 500, json: { error: { code: "internal", message: "x", details: null } } })));
  await page.goto(`/t/${treeId}/calendar`);
  await expect(page.getByRole("alert").first()).toBeVisible({ timeout: 20_000 });
  const settled = calls;
  await page.waitForTimeout(5000);
  expect(calls - settled).toBeLessThanOrEqual(3); // it does not go round for ever
  await page.unroute("**/calendar-feed*");

  await page.goto(`/t/${treeId}/people/${id}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("button", { name: /^Account: / }).focus();
  await page.keyboard.press("Enter");
  const account = page.locator("header").getByRole("link", { name: "My account" });
  await expect(account).toBeVisible();
  await page.getByRole("link", { name: "View in tree" }).focus(); // leaving the menu closes it
  await expect(account).toBeHidden();

  // saving without a connection: plain words at once, and the button works again
  await page.getByRole("button", { name: "Edit details" }).tap();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Occupation").fill("Teacher");
  await ctx.setOffline(true);
  await dialog.getByRole("button", { name: /^Save/ }).tap();
  await expect(dialog.getByText(/Could not reach the server/)).toBeVisible();
  await ctx.setOffline(false);
  await dialog.getByRole("button", { name: /^Save/ }).tap();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Teacher").first()).toBeVisible();
  await ctx.close();
});

test("a page that cannot be fetched keeps the app around it", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext(PHONE);
  const { treeId } = await registerWithTree(ctx, baseURL!, "Iyer Family", "Asha Iyer");
  const page = await ctx.newPage();
  await page.goto(`/t/${treeId}/people`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.route(/(CalendarPage|calendar)[^/]*\.(js|tsx)/i, (r) => r.abort());
  await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, `/t/${treeId}/calendar`);
  await expect(page.getByRole("heading", { name: "This page did not open" })).toBeVisible();
  await expect(page.locator("nav").filter({ hasText: "Memories" }).last()).toBeVisible();
  await expect(page.getByRole("heading", { name: "This page did not open" })).toBeFocused();
  await ctx.setOffline(true);
  await page.getByRole("button", { name: "Try again" }).tap();
  await expect(page.getByText(/There is still no connection/)).toBeVisible();
  await ctx.setOffline(false);
  await page.unroute(/(CalendarPage|calendar)[^/]*\.(js|tsx)/i);
  await page.getByRole("button", { name: "Try again" }).tap();
  await expect(page.getByRole("heading", { level: 1, name: /calendar/i })).toBeVisible();
  await ctx.close();
});

for (const size of ["normal", "largest"]) {
  test(`words in the fan chart and the web can be read on a phone (${size})`, async ({ browser, baseURL }) => {
    const ctx = await browser.newContext(PHONE);
    await ctx.addInitScript((v) => localStorage.setItem("vsh_text", v), size);
    const { treeId } = await registerWithTree(ctx, baseURL!, "Iyer Family", "Asha Iyer");
    const { id } = await createPerson(ctx, baseURL!, treeId, "Krishnan", "Iyer");
    const add = (to: string, given: string, sex: string) =>
      api<{ person: { id: string } }>(ctx, "POST", `/trees/${treeId}/people/${to}/relatives`, { relation: "parent", new_person: { profile_status: "deceased", sex_at_birth: sex, names: [{ given_name: given, surname: "Iyer" }] } }, baseURL!);
    const father = await add(id, "Ramaswamy", "male");
    await add(id, "Lakshmi", "female");
    await add(father.person.id, "Venkataraman", "male");
    const page = await ctx.newPage();
    await page.goto(`/t/${treeId}/visualizations?person=${id}`);
    const least = size === "normal" ? 10.5 : 13;
    const fan = page.locator('svg[data-shape]');
    await expect(fan).toBeVisible();
    // the chart is redrawn when the family arrives, so measure until it stands still
    const readable = (texts: ReturnType<Page["locator"]>, count: number) =>
      expect(async () => {
        const found = await texts.evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize) * (e as SVGTextElement).getScreenCTM()!.a));
        expect(found.length).toBeGreaterThanOrEqual(count);
        for (const px of found) expect(px).toBeGreaterThanOrEqual(least);
      }).toPass({ timeout: 10_000 });
    await readable(fan.locator("[data-slot='1'] text"), 2);
    await expect(fan.locator("[data-slot='1']")).toContainText("Krishnan");
    // no word leaves the shape it is written in: the name's corners are inside the half disc
    const spill = await fan.locator("[data-slot='1']").evaluate((g) => {
      const disc = g.querySelector("path")!.getBoundingClientRect();
      const [cx, cy, r] = [disc.left + disc.width / 2, disc.bottom, disc.height];
      return Math.max(...[...g.querySelectorAll("text")].filter((t) => t.textContent).map((t) => { const b = t.getBoundingClientRect(); return Math.hypot(b.width / 2 + Math.abs(b.left + b.width / 2 - cx), cy - (b.top + b.height * 0.2)) - r; }));
    });
    expect(spill).toBeLessThanOrEqual(1);
    await page.getByRole("tab", { name: "Relationship web" }).tap();
    await readable(page.locator("main section svg text").filter({ hasText: /Iyer/ }), 3);
    await expect(page.getByText("Parent and child", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({ path: `/tmp/web-${size}.png` });
    await page.getByRole("tab", { name: "Fan chart" }).tap();
    await expect(fan).toBeVisible();
    await page.screenshot({ path: `/tmp/fan-${size}.png` });
    await ctx.close();
  });
}

test("search opens ready to type, help is in the account menu, and a folded brother is offered in words", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext(PHONE);
  const { treeId } = await registerWithTree(ctx, baseURL!, "Rawat Family", "Nisha Rawat");
  const { id: me } = await createPerson(ctx, baseURL!, treeId, "Nisha", "Rawat");
  const add = (relation: string, given: string, sex: string) => api<{ person: { id: string } }>(ctx, "POST", `/trees/${treeId}/people/${me}/relatives`, { relation, new_person: { profile_status: "deceased", sex_at_birth: sex, names: [{ given_name: given, surname: "Rawat" }] } }, baseURL!);
  const mother = (await add("parent", "Leela", "female")).person.id;
  const father = (await add("parent", "Mohan", "male")).person.id;
  const brother = (await createPerson(ctx, baseURL!, treeId, "Karan", "Rawat")).id;
  for (const p of [mother, father]) await api(ctx, "POST", `/trees/${treeId}/people/${p}/relatives`, { relation: "child", existing_person_id: brother, relationship_type: "biological_parent" }, baseURL!);
  // the marriage is written down last: it still gathers both children
  await api(ctx, "POST", `/trees/${treeId}/people/${father}/relatives`, { relation: "spouse", existing_person_id: mother, relationship_type: "spouse" }, baseURL!);

  const page = await ctx.newPage();
  await page.goto(`/t/${treeId}`);
  await page.locator(`header a[href$="/search"]`).tap();
  await expect(page.locator("main input").first()).toBeFocused();

  await page.locator("header button[aria-expanded]").last().tap();
  await page.locator("header").getByRole("link", { name: "Help and guides" }).tap();
  await expect(page).toHaveURL(/\/guides$/);

  await page.goto(`/t/${treeId}/tree/${me}?view=chart&dir=family`);
  const chart = page.locator("main svg[role=group]");
  await expect(chart.getByText("Leela Rawat").first()).toBeVisible();
  await expect(chart.getByText("Karan Rawat")).toHaveCount(0);
  await page.getByRole("button", { name: "Show Nisha Rawat's brothers and sisters" }).tap();
  await expect(chart.getByText("Karan Rawat").first()).toBeVisible();

  await page.goto(`/t/${treeId}/people/${mother}?tab=family`);
  await expect(page.getByText("Other children")).toHaveCount(0);
  await expect(page.locator("article.card").filter({ hasText: "Mohan" })).toContainText("Karan");
  await ctx.close();
});
