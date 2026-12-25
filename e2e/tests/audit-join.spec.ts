import { readFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { PASSWORD, api, createPerson, openVerificationLink, registerVerified, registerWithTree, uniqueEmail } from "./helpers";

/**
 * UX audit of 25 December 2026, joining and signing in: items 2, 3, 4, 5, 8, 18, 19, 20, 21, 25, 26 and
 * 57. Real API, real browser, English and Hindi, phone to desktop; nothing is mocked.
 */
const SHOTS = process.env.VSH_E2E_SHOTS;
const SIZES = { m: [390, 844], t: [820, 1180], d: [1440, 900] } as const;
type Lang = "en" | "hi";

function words(lang: Lang) {
  const all = JSON.parse(readFileSync(path.resolve(process.cwd(), `../frontend/src/i18n/locales/${lang}.json`), "utf-8")) as Record<string, unknown>;
  return (key: string, values: Record<string, string> = {}) => {
    const s = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], all);
    if (typeof s !== "string") throw new Error(`no text ${key}`);
    return s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => values[k] ?? "");
  };
}

/** A browser on which this language was chosen before. */
async function choose(ctx: BrowserContext, lang: Lang) {
  await ctx.addInitScript((l) => {
    if (!localStorage.getItem("vsh_lang")) localStorage.setItem("vsh_lang", l);
  }, lang);
}

/** No sideways scrolling at any width, no serious accessibility fault, and a picture at each size. */
async function look(page: Page, name: string, lang: Lang) {
  const before = page.viewportSize()!;
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  for (const [size, [width, height]] of [["s", [360, 740]], ...Object.entries(SIZES)] as [string, readonly [number, number]][]) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways scroll: ${name} ${lang} ${width}px`).toBeLessThanOrEqual(0);
    if (SHOTS && size !== "s") await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${size}.png`, fullPage: true });
  }
  await page.setViewportSize(before);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
  expect.soft(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes[0]?.html}`), `axe: ${name} ${lang}`).toEqual([]);
}

const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/, "");

test.use({ viewport: { width: 390, height: 844 } });

for (const lang of ["en", "hi"] as Lang[]) {
  const w = words(lang);

  test(`a link says what it is before asking for an account, and waiting is explained [${lang}]`, async ({ page, browser, baseURL }) => {
    const owner = page.context();
    await choose(owner, lang);
    const { treeId } = await registerWithTree(owner, baseURL!, "Kulkarni parivar", "Kamala Kulkarni");
    const person = await createPerson(owner, baseURL!, treeId, "Sunil", "Kulkarni", { profile_status: "living" });
    const claim = await api<{ url: string }>(owner, "POST", `/trees/${treeId}/people/${person.id}/claim-invites`, { offered_role: "VIEWER" }, baseURL!);
    const email = uniqueEmail("sunil");
    const invited = await api<{ token: string }>(owner, "POST", `/trees/${treeId}/invitations`, { email, roles: ["VIEWER"] }, baseURL!);

    const theirs = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
    await choose(theirs, lang);
    const p = await theirs.newPage();

    // items 5 and 26: both kinds of link, signed out; an account first, nobody named
    for (const [link, shot] of [
      [pathOf(claim.url), "05-claim-link"],
      [`/invite/${invited.token}`, "26-invite-link"],
    ] as const) {
      await p.goto(link);
      await expect(p.getByRole("heading", { name: w("join.invited.title") })).toBeVisible();
      const ways = p.locator('main a[href*="next="], a[href*="next="]');
      await expect(ways).toHaveText([w("auth.createAccount"), w("join.invited.haveAccount")]);
      await expect(p.locator("body")).not.toContainText(/Kulkarni|Kamala|Sunil/);
      await look(p, shot, lang);
    }
    await p.goto("/invite/not-a-token-anyone-was-given");
    await expect(p.getByText(w("join.link.used"))).toBeVisible();
    await expect(p.getByRole("link", { name: w("auth.createAccount") })).toHaveCount(0);
    await look(p, "05-used-link", lang);

    // item 25: the short form, in the family's words
    await registerVerified(theirs, baseURL!, email, "Sunil Kulkarni");
    await p.goto(pathOf(claim.url));
    const join = p.getByRole("button", { name: w("claimLink.submit") });
    await expect(join).toBeVisible();
    await expect(p.locator("form").getByRole("checkbox")).toHaveCount(2);
    await look(p, "25-claim-form", lang);
    await join.click();
    await expect(p.locator("form").getByRole("checkbox").first()).toBeFocused();
    for (const box of await p.locator("form").getByRole("checkbox").all()) await box.check();
    await join.click();
    await expect(p.getByText(w("claimLink.submitted")).first()).toBeVisible();

    // item 4: the waiting card, and nothing of the family beyond who sent the link
    await p.getByRole("link", { name: w("claimLink.home") }).click();
    await expect(p.getByRole("heading", { name: w("join.waiting.title", { name: "Kamala Kulkarni" }) })).toBeVisible();
    await expect(p.locator("body")).not.toContainText("Kulkarni parivar");
    const remind = decodeURIComponent((await p.getByRole("link", { name: w("join.waiting.remind") }).getAttribute("href"))!);
    expect(remind).toContain("https://wa.me/?text=");
    expect(remind).not.toMatch(/Kulkarni|Kamala|Sunil/);
    await look(p, "04-waiting-card", lang);

    // the owner lets them in: a moment worth marking, and a message ready to send
    await page.goto(`/t/${treeId}/admin/claims`);
    await expect(page.getByRole("heading", { level: 1, name: w("claims.title") })).toBeVisible();
    await page.getByRole("button", { name: w("claims.approve"), exact: true }).click();
    await expect(page.getByText(w("join.approved.first"))).toBeVisible();
    const tell = decodeURIComponent((await page.getByRole("link", { name: w("join.approved.button") }).getAttribute("href"))!);
    expect(tell).not.toMatch(/Kulkarni|Kamala|Sunil/);
    await look(page, "04-first-relative-joined", lang);

    // they need not reload: the card gives way to the tree
    await expect(p.getByRole("link", { name: /Kulkarni parivar/ })).toBeVisible({ timeout: 40_000 });
    await expect(p.getByRole("heading", { name: w("join.waiting.title", { name: "Kamala Kulkarni" }) })).toHaveCount(0);
    await theirs.close();
  });

  test(`signing in: mistakes at the field, focus kept, language kept, signed out said [${lang}]`, async ({ page, browser, baseURL }) => {
    // the account was made elsewhere in English
    const email = uniqueEmail("leela");
    const other = await browser.newContext({ baseURL });
    await registerVerified(other, baseURL!, email, "Leela Menon");
    await other.close();

    const ctx = page.context();
    await choose(ctx, lang);
    const emailField = page.locator('input[type="email"]');
    const password = page.locator('input[autocomplete="current-password"]');
    const go = page.getByRole("button", { name: w("auth.login"), exact: true });

    // item 8: found in the browser, in this language, at the field
    await page.goto("/login");
    await emailField.fill("leela@");
    await go.click();
    await expect(emailField).toHaveAccessibleDescription(new RegExp(w("join.err.emailInvalid").slice(0, 20)));
    await expect(password).toHaveAccessibleDescription(w("join.err.passwordMissing"));
    await expect(emailField).toBeFocused();
    await look(page, "08-sign-in-fields", lang);

    // the "check your email" page moves focus to its heading in the same quiet way
    await page.goto("/register");
    await page.locator('input[autocomplete="name"]').fill("Leela Menon");
    await emailField.fill(uniqueEmail("quiet"));
    await page.locator('input[autocomplete="new-password"]').fill(PASSWORD);
    await page.getByRole("button", { name: w("auth.createAccount") }).click();
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toBeFocused();
    expect(await h1.evaluate((h) => getComputedStyle(h).outlineStyle)).toBe("none");
    await look(page, "P03-heading-no-outline", lang);
    await page.goto("/login");

    // item 57: after the server refuses, the reader is on the field to correct
    await emailField.fill(email);
    await password.fill("not-the-password");
    await go.click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(password).toBeFocused();
    await look(page, "57-focus-after-failure", lang);

    // item 18: the language chosen here stays and is saved to the account
    await password.fill(PASSWORD);
    await go.click();
    await expect(page.getByRole("heading", { level: 1, name: w("trees.title") })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect.poll(async () => (await api<{ preferred_language: string }>(ctx, "GET", "/auth/me", undefined, baseURL!)).preferred_language).toBe(lang);
    await look(page, "18-language-kept", lang);

    // signing out says so
    await page.getByRole("banner").getByRole("button", { name: /Leela Menon/ }).click();
    await page.getByRole("button", { name: w("auth.logout") }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("status").filter({ hasText: w("join.signedOut") })).toBeVisible();
    await look(page, "P01-signed-out", lang);

    // register: every field at once, in this language
    await page.goto("/register");
    await page.getByRole("button", { name: w("auth.createAccount") }).click();
    await expect(page.getByText(w("join.err.nameMissing"))).toBeVisible();
    await expect(page.locator('input[autocomplete="name"]')).toBeFocused();
    await look(page, "08-register-fields", lang);

    // item 21: said before the number is typed, with email one tap away
    await page.goto("/login");
    await page.getByRole("button", { name: w("phoneAuth.open") }).click();
    await expect(page.getByText(w("join.phone.indiaOnly"))).toBeVisible();
    const tel = page.locator('input[type="tel"]');
    await tel.fill("+44 7700 900123");
    await page.getByRole("button", { name: w("phoneAuth.sendCode") }).click();
    await expect(page.getByText(w("join.err.phoneAbroad"))).toBeVisible();
    await expect(tel).toBeFocused();
    await look(page, "21-india-only", lang);
    await page.getByRole("button", { name: w("phoneAuth.useEmail") }).click();
    await expect(emailField).toBeVisible();
  });

  test(`first run: the sketch survives, the step survives, and marriage is asked [${lang}]`, async ({ page, baseURL }) => {
    const ctx = page.context();
    await choose(ctx, lang);
    await page.goto("/");
    const planter = page.locator("form").filter({ has: page.getByRole("heading", { name: new RegExp(w("landing.plant.titleA")) }) });
    for (const [role, name] of [["self", "Asha Iyer"], ["father", "Ravi Iyer"], ["mother", "Lalitha Iyer"], ["grandfather", "Venkat Iyer"]]) await planter.getByLabel(w(`landing.plant.fields.${role}`)).fill(name);
    await expect(page.getByText(w("landing.plant.note"))).toBeVisible();

    // item 2: the emailed link opens a new tab, and the names are there
    const email = uniqueEmail("asha");
    await api(ctx, "POST", "/auth/register", { email, password: PASSWORD, display_name: "Asha Iyer", preferred_language: lang, next: "/welcome" }, baseURL!);
    const tab = await ctx.newPage();
    await page.close();
    await openVerificationLink(tab, email);
    await tab.waitForURL(/\/welcome/);
    await tab.getByRole("button", { name: w("onboarding.notice.next") }).click();
    // the new step's heading takes focus for screen readers, without a box drawn round it
    const heading = tab.getByRole("heading", { name: w("onboarding.steps.tree") });
    await expect(heading).toBeFocused();
    expect(await heading.evaluate((h) => getComputedStyle(h).outlineStyle)).toBe("none");
    await expect(tab.getByRole("textbox")).toHaveValue(w("landing.plant.treeTitle", { surname: "Iyer" }));
    await look(tab, "02-draft-in-new-tab", lang);
    await tab.getByRole("button", { name: w("onboarding.tree.create") }).click();
    await expect(tab).toHaveURL(/step=family&tree=/);
    await expect(tab.getByRole("group", { name: w("onboarding.family.father"), exact: true }).getByRole("textbox").first()).toHaveValue("Ravi");

    // item 19: a refresh stays on this step of this tree; Back leads to the same tree, not a second one
    const treeId = new URL(tab.url()).searchParams.get("tree")!;
    await tab.reload();
    await expect(tab.getByRole("heading", { name: w("onboarding.steps.family") })).toBeVisible();
    await tab.goBack();
    await expect(tab.getByRole("button", { name: w("join.welcome.continue") })).toBeVisible();
    await look(tab, "19-back-to-tree-name", lang);
    await tab.getByRole("button", { name: w("join.welcome.continue") }).click();
    expect(new URL(tab.url()).searchParams.get("tree")).toBe(treeId);
    expect(await api<unknown[]>(ctx, "GET", "/trees", undefined, baseURL!)).toHaveLength(1);

    // items 3 and 20: the question, unanswered, and the statement about living relatives
    const question = tab.getByRole("group", { name: w("join.married.question", { a: "Ravi", b: "Lalitha" }) });
    await expect(question).toBeVisible();
    for (const r of await question.getByRole("radio").all()) await expect(r).not.toBeChecked();
    const consent = tab.locator("form").getByRole("checkbox");
    await expect(consent).not.toBeChecked();
    await question.getByRole("radio", { name: w("join.married.yes") }).check();
    await look(tab, "03-married-question", lang);
    await tab.getByRole("button", { name: w("onboarding.family.save") }).click();
    await expect(consent).toBeFocused();
    await look(tab, "20-statement", lang);
    await consent.check();
    await tab.getByRole("button", { name: w("onboarding.family.save") }).click();

    await expect(tab.getByText(w("join.moment.three"))).toBeVisible();
    await look(tab, "P02-three-generations", lang);
    expect(await tab.evaluate(() => localStorage.getItem("vsh.treeDraft"))).toBeNull();
    await tab.reload();
    await expect(tab.getByRole("button", { name: w("claimInvite.create", { name: "Ravi Iyer" }) })).toBeVisible();
    await tab.getByRole("button", { name: w("common.back") }).click();
    await expect(tab.getByText(w("join.welcome.alreadySaved"))).toBeVisible();
    await look(tab, "19-already-saved", lang);

    const people = (await api<{ items: { id: string; display_name: string }[] }>(ctx, "GET", `/trees/${treeId}/people`, undefined, baseURL!)).items;
    expect(people).toHaveLength(4);
    const ravi = people.find((x) => x.display_name === "Ravi Iyer")!;
    const family = await api<{ unions: { partner: { person: { display_name: string } } }[] }>(ctx, "GET", `/trees/${treeId}/people/${ravi.id}/family`, undefined, baseURL!);
    expect(family.unions.map((u) => u.partner.person.display_name)).toEqual(["Lalitha Iyer"]);
  });

  test(`the children's other parent is offered before a new spouse is typed [${lang}]`, async ({ page, baseURL }) => {
    const ctx = page.context();
    await choose(ctx, lang);
    const { treeId } = await registerWithTree(ctx, baseURL!, "Rao kutumb", "Deepa Rao");
    const child = await createPerson(ctx, baseURL!, treeId, "Arjun", "Rao", { profile_status: "living" });
    const add = (given: string, sex: string) =>
      api<{ person: { id: string } }>(ctx, "POST", `/trees/${treeId}/people/${child.id}/relatives`, { relation: "parent", new_person: { sex_at_birth: sex, profile_status: "living", names: [{ given_name: given, surname: "Rao", is_preferred: true }] } }, baseURL!);
    const father = await add("Mohan", "male");
    await add("Deepa", "female");
    const unions = async () => (await api<{ unions: unknown[] }>(ctx, "GET", `/trees/${treeId}/people/${father.person.id}/family`, undefined, baseURL!)).unions.length;
    expect(await unions()).toBe(0);

    await page.goto(`/t/${treeId}/tree/${father.person.id}?view=family`);
    await page.getByRole("button", { name: w("treeView.family.addSpouse") }).click();
    const dialog = page.getByRole("dialog", { name: w("join.coParent.title") });
    await expect(dialog.getByText("Deepa Rao", { exact: true })).toBeVisible();
    await look(page, "03-co-parent-offered", lang);
    expect(await unions()).toBe(0);
    await dialog.getByRole("button", { name: w("join.coParent.yes") }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: w("treeView.family.addSpouse") })).toHaveCount(0);
    expect(await unions()).toBe(1);
  });
}
