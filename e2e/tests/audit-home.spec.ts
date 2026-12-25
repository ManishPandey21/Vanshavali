import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { PASSWORD, api, createPerson, registerVerified, registerWithTree, uniqueEmail } from "./helpers";

/** UX audit of 25 Dec 2026, "home" area: items 8, 51, 52, 54–56, 58, 59, 62, 63 and the text sizes. */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function language(ctx: BrowserContext, lang: "en" | "hi", baseURL: string) {
  await api(ctx, "PATCH", "/auth/me", { preferred_language: lang }, baseURL);
  await ctx.addInitScript((l) => localStorage.setItem("vsh_lang", l), lang);
}

/** The same signed-in person on a phone. */
async function phone(browser: Browser, from: BrowserContext, baseURL: string, over: object = {}) {
  return browser.newContext({ ...PHONE, ...over, baseURL, storageState: await from.storageState() });
}

async function family(ctx: BrowserContext, base: string, treeId: string) {
  const ramesh = await createPerson(ctx, base, treeId, "Ramesh", "Tiwari", { profile_status: "deceased", sex_at_birth: "male" });
  const mohan = await createPerson(ctx, base, treeId, "Mohan", "Tiwari", { profile_status: "deceased", sex_at_birth: "male" });
  const asha = await createPerson(ctx, base, treeId, "Asha", "Tiwari", { profile_status: "deceased", sex_at_birth: "female" });
  for (const [a, b] of [[ramesh, mohan], [mohan, asha]])
    await api(ctx, "POST", `/trees/${treeId}/relationships`, { person_a_id: a.id, person_b_id: b.id, type: "biological_parent" }, base);
  return { ramesh, mohan, asha };
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("a young tree comes first on Home, and the menu has three plain groups", async ({ browser, context, baseURL }) => {
  const base = baseURL!;
  const { treeId } = await registerWithTree(context, base, "Tiwari parivar");
  await family(context, base, treeId);
  const ctx = await phone(browser, context, base);
  const page = await ctx.newPage();
  await page.goto(`/t/${treeId}`);
  await expect(page.getByRole("link", { name: "Your tree has begun: 3 people, 3 generations" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Immediate family of Mohan Tiwari" })).toBeVisible();
  await expect(page.getByText(/quiet week/)).toHaveCount(0);

  await page.getByRole("navigation", { name: "Main sections" }).getByRole("button", { name: "More" }).click();
  const more = page.getByRole("dialog");
  await expect(more.getByRole("heading", { level: 3 })).toHaveText(["Family", "Records", "Settings"]);
  // the caretaker's tasks are apart, and closed until wanted
  await expect(more.getByRole("link", { name: /Possible duplicates/ })).toBeHidden();
  await more.getByText("Looking after the tree").click();
  await expect(more.getByRole("link", { name: /Possible duplicates/ })).toBeVisible();
  await more.getByText("Add to your family record").click();
  await more.getByRole("link", { name: /Homes and branches/ }).click();
  // one entry, three tabs, and every old address still opens its own
  const tabs = page.getByRole("navigation", { name: "Homes and branches" });
  for (const [path, tab, title] of [["households", "Households", "Households"], ["branches", "Branches", "Branches"], ["joint-family", "Joint family", "Joint family"]]) {
    await page.goto(`/t/${treeId}/${path}`);
    await expect(tabs.getByRole("link", { name: tab, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }
  await ctx.close();
});

test("a viewer reads words meant for a viewer, and member cards show their actions on a phone", async ({ browser, context, baseURL }) => {
  const base = baseURL!;
  const { treeId } = await registerWithTree(context, base, "Shukla parivar");
  const email = uniqueEmail("viewer");
  const invite = await api<{ token: string }>(context, "POST", `/trees/${treeId}/invitations`, { email, roles: ["VIEWER"] }, base);
  const theirs = await browser.newContext({ ...PHONE, baseURL });
  await registerVerified(theirs, base, email, "Viewer Cousin");
  const me = await theirs.request.get(`${base}/api/v1/auth/me`);
  if (!me.ok()) await api(theirs, "POST", "/auth/login", { email, password: PASSWORD }, base);
  await api(theirs, "POST", `/invitations/${invite.token}/accept`, {}, base);
  const page = await theirs.newPage();
  await page.goto(`/t/${treeId}`);
  await expect(page.getByRole("heading", { name: "Nobody has been added yet" })).toBeVisible();
  for (const path of ["memories", "households", "places", "traditions", "collections"]) {
    await page.goto(`/t/${treeId}/${path}`);
    await expect(page.getByText("When your family adds something, you will see it here.")).toBeVisible();
  }
  await theirs.close();

  const ctx = await phone(browser, context, base);
  const members = await ctx.newPage();
  await members.goto(`/t/${treeId}/admin/members`);
  const row = members.getByRole("row", { name: /Viewer Cousin/ });
  for (const name of ["Change roles", "Remove Viewer Cousin"]) {
    const box = (await row.getByRole("button", { name }).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  expect(await sideways(members)).toBe(0);
  await ctx.close();
});

test("a failure on our side is said plainly in Hindi, with a way to try again", async ({ context, page, baseURL }) => {
  const base = baseURL!;
  const { treeId } = await registerWithTree(context, base, "Dube parivar");
  await language(context, "hi", base);
  let broken = true;
  await page.route("**/api/v1/trees/*/places?*", (r) => (broken ? r.fulfill({ status: 500, contentType: "text/html", body: "<h1>500</h1>" }) : r.continue()));
  await page.goto(`/t/${treeId}/places`);
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible({ timeout: 20_000 });
  await expect(alert).not.toContainText(/500|failed|error/i);
  broken = false;
  await alert.getByRole("button", { name: "फिर से कोशिश करें" }).click();
  await expect(page.getByText("अभी कोई स्थान नहीं")).toBeVisible();
});

test("a page whose code cannot be fetched says so instead of going blank", async ({ context, page, baseURL }) => {
  const { treeId } = await registerWithTree(context, baseURL!, "Ojha parivar");
  await page.route("**/pages/tree/PlacesPage*", (r) => r.abort());
  await page.goto(`/t/${treeId}/places`);
  await expect(page.getByRole("heading", { name: "This page did not open" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("the frame is there before the server has answered, and nothing asks for a visitor without a session", async ({ browser, context, page, baseURL }) => {
  const { treeId } = await registerWithTree(context, baseURL!, "Pathak parivar");
  let go = () => {};
  const held = new Promise<void>((r) => (go = r));
  await page.route("**/api/v1/**", async (r) => {
    await held;
    await r.continue();
  });
  await page.goto(`/t/${treeId}`);
  await expect(page.getByRole("navigation", { name: "Tree navigation" }).getByRole("link", { name: "People" })).toBeVisible();
  await expect(page.locator("main .skeleton").first()).toBeVisible();
  go();
  await expect(page.getByRole("heading", { level: 1, name: "Pathak parivar" })).toBeVisible();

  const stranger = await browser.newContext({ baseURL });
  const out = await stranger.newPage();
  const asked: string[] = [];
  out.on("request", (r) => r.url().includes("/api/v1/trees") && asked.push(r.url()));
  await out.goto(`/t/${treeId}`);
  await expect(out).toHaveURL(/\/login\?next=/);
  expect(asked).toEqual([]);
  await stranger.close();
});

test("family dates are in Hindi, and only names stay as they were written", async ({ context, page, baseURL }) => {
  const base = baseURL!;
  const { treeId } = await registerWithTree(context, base, "Mishra parivar");
  const { mohan } = await family(context, base, treeId);
  const soon = new Date(Date.now() + 3 * 86_400_000);
  await api(context, "POST", `/trees/${treeId}/events`, { type: "death", participants: [{ person_id: mohan.id }], date: { precision: "exact", year: 1990, month: soon.getMonth() + 1, day: soon.getDate() } }, base);
  await language(context, "hi", base);
  for (const path of ["calendar", "reminders"]) {
    await page.goto(`/t/${treeId}/${path}`);
    const line = page.getByRole("listitem").filter({ hasText: "Mohan Tiwari" }).first();
    await expect(line).toBeVisible();
    expect((await line.innerText()).replace(/Mohan Tiwari/g, "")).not.toMatch(/[A-Za-z]{3,}/);
  }
});

test("at the largest text on a 360 px phone no page scrolls sideways, and no text is under 14 px", async ({ browser, context, baseURL }) => {
  test.setTimeout(180_000);
  const base = baseURL!;
  const { treeId } = await registerWithTree(context, base, "Upadhyay parivar");
  await family(context, base, treeId);
  await language(context, "hi", base);
  const ctx = await phone(browser, context, base, { viewport: { width: 360, height: 740 } });
  await ctx.addInitScript(() => {
    localStorage.setItem("vsh_lang", "hi");
    localStorage.setItem("vsh_text", "largest");
  });
  const page = await ctx.newPage();
  for (const path of ["", "/households", "/branches", "/joint-family", "/calendar", "/reminders", "/timeline", "/memories", "/collections", "/places", "/sources", "/traditions", "/questions", "/import-export", "/property", "/admin/members", "/admin/settings"]) {
    await page.goto(`/t/${treeId}${path}`);
    await expect(page.locator("main h1")).toBeVisible();
    await expect(page.locator("main .skeleton")).toHaveCount(0);
    expect.soft(await sideways(page), path || "home").toBe(0);
    const small = await page.evaluate(() => {
      const out: string[] = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        const e = w.currentNode.parentElement;
        if (!e || !w.currentNode.textContent?.trim() || !e.getClientRects().length || e.closest(".sr-only, script, style, svg")) continue;
        if (parseFloat(getComputedStyle(e).fontSize) < 14) out.push(e.textContent!.slice(0, 40));
      }
      return out;
    });
    expect.soft(small, path || "home").toEqual([]);
  }
  await ctx.close();
});

test("a phone held sideways keeps four fifths of its height for the page", async ({ browser, context, baseURL }) => {
  const base = baseURL!;
  const { treeId } = await registerWithTree(context, base, "Bajpai parivar");
  const ctx = await phone(browser, context, base, { viewport: { width: 844, height: 390 } });
  const page = await ctx.newPage();
  await page.goto(`/t/${treeId}/places`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const bar = (await page.getByRole("navigation", { name: "Main sections" }).boundingBox())!;
  await page.evaluate(() => window.scrollTo(0, 200));
  const header = await page.locator("header").first().evaluate((h) => ({ sticky: getComputedStyle(h).position === "sticky", height: h.getBoundingClientRect().height }));
  expect((bar.height + (header.sticky ? header.height : 0)) / 390).toBeLessThan(0.2);
  expect(header.height + bar.height).toBeLessThan(110);
  await ctx.close();
});
