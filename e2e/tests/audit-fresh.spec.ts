import { expect, test, type BrowserContext } from "@playwright/test";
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
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ["", "/tree", "/people", "/calendar", "/search"]) {
        await page.goto(`/t/${treeId}${path}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-text", "largest");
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
