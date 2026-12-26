import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import en from "../../frontend/src/i18n/locales/en.json" with { type: "json" };
import hi from "../../frontend/src/i18n/locales/hi.json" with { type: "json" };
import { PASSWORD, api, confirmNotice, createPerson, giveConsent, latestMail, linkPath, registerVerified, registerWithTree, uniqueEmail } from "./helpers";

/**
 * ADR-0054: the personal-data notice, optional permissions, withdrawal, and a guardian's consent for a
 * child. Real API and browser, English and Hindi, phone and desktop; nothing is mocked.
 */
const SHOTS = process.env.VSH_E2E_SHOTS;
const words = { en, hi } as const;
type Lang = keyof typeof words;

async function look(page: Page, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${name}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/consent-${name}.png`, fullPage: true });
}

/** A signed-in account that has not seen the notice, as a new member's is. */
async function newcomer(page: Page, baseURL: string, name = "Leela Menon"): Promise<void> {
  const email = uniqueEmail("consent");
  const ctx = page.context();
  await api(ctx, "POST", "/auth/register", { email, password: PASSWORD, display_name: name, preferred_language: "en" }, baseURL);
  const token = linkPath(await latestMail(email, "verify_email"), "verify-email").split("/")[2].split(/[?#]/)[0];
  await api(ctx, "POST", "/auth/verify-email", { token }, baseURL);
}

for (const [lang, width] of [["en", 1280], ["hi", 390], ["en", 320], ["hi", 820]] as [Lang, number][]) {
  test(`the notice, separate permissions and withdrawal [${lang} ${width}]`, async ({ page, baseURL }) => {
    const t = words[lang];
    await page.setViewportSize({ width, height: 860 });
    await page.context().addInitScript((l) => localStorage.setItem("vsh_lang", l), lang);
    await newcomer(page, baseURL!);
    const notice = await api<{ title: string; paragraphs: string[]; accept_label: string; options: { title: string }[] }>(page.context(), "GET", `/consent-notice?lang=${lang}`, undefined, baseURL!);

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: notice.title })).toBeVisible();
    const main = page.getByRole("main");
    for (const p of notice.paragraphs) await expect(main).toContainText(p);
    await expect(main.getByRole("link", { name: "grievance@vanshavali.app" })).toHaveAttribute("href", "mailto:grievance@vanshavali.app");
    await expect(main.getByRole("link", { name: new RegExp(t.consentPage.policy) })).toHaveAttribute("href", "/privacy");
    const boxes = main.getByRole("checkbox");
    await expect(boxes).toHaveCount(6);
    for (const b of await boxes.all()) await expect(b).not.toBeChecked();
    await look(page, `1-notice-${lang}-${width}`);

    // nothing happens without the tick, and the reader is taken to the box
    await main.getByRole("button", { name: t.consentPage.confirm }).click();
    const accept = main.getByRole("checkbox", { name: notice.accept_label });
    await expect(accept).toBeFocused();
    await expect(accept).toHaveAccessibleDescription(t.consentPage.tick);

    await accept.check();
    await main.getByRole("checkbox", { name: notice.options[3].title }).check();
    await main.getByRole("button", { name: t.consentPage.confirm }).click();
    await expect(page.getByRole("heading", { level: 1, name: t.trees.title })).toBeVisible();

    // My permissions shows exactly what was ticked, and a switch changes it
    await page.goto("/account#permissions");
    const box = page.getByRole("region", { name: t.permissions.title });
    await expect(box.getByRole("switch", { name: notice.options[3].title })).toBeChecked();
    const contact = box.getByRole("switch", { name: notice.options[0].title });
    await expect(contact).not.toBeChecked();
    await contact.click();
    await expect(contact).toBeChecked();
    await box.getByText(t.permissions.history).click();
    await box.getByText(t.permissions.wording).last().click();
    await expect(box.getByText(notice.accept_label)).toBeVisible();
    await look(page, `2-permissions-${lang}-${width}`);

    // withdrawal: one dialog, no reason, and the trees are closed
    await box.getByRole("button", { name: t.permissions.withdraw.button }).click();
    const dialog = page.getByRole("dialog", { name: t.permissions.withdraw.confirmTitle });
    await look(page, `3-withdraw-${lang}-${width}`);
    await dialog.getByRole("button", { name: t.permissions.withdraw.button }).click();
    await expect(box.getByRole("link", { name: t.permissions.readConfirm })).toBeVisible();
    await page.goto("/");
    await expect(page.getByText(t.consentPage.lead.withdrawn)).toBeVisible();
    await confirmNotice(page);
    await expect(page.getByRole("heading", { level: 1, name: t.trees.title })).toBeVisible();
  });
}

test("a member from before the notice can put it off for this visit", async ({ page, baseURL }) => {
  await registerWithTree(page.context(), baseURL!, "Older parivar");
  // the server marks such accounts in the migration; here its answer is changed on the way to the page
  await page.route("**/api/v1/auth/me", async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, json: { ...(await res.json()), consent_state: "due" } });
  });
  await page.goto("/");
  await expect(page.getByText(en.consentPage.lead.due)).toBeVisible();
  await look(page, "4-due");
  await page.getByRole("button", { name: en.consentPage.later }).click();
  await expect(page.getByRole("link", { name: /Older parivar/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: /Older parivar/ })).toBeVisible();
  // a request still being answered when the test ends must not fail it
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("a mother outside the tree consents for her child, an admin confirms, and she can take it back", async ({ page, browser, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Menon parivar", "Ravi Menon");
  const year = new Date().getFullYear() - 7;
  const child = await createPerson(ctx, baseURL!, treeId, "Anaya", "Menon", { profile_status: "living", birth: { date: { precision: "exact", year, month: 1, day: 15 } } });
  await createPerson(ctx, baseURL!, treeId, "Gopal", "Menon", { profile_status: "living" });

  await page.setViewportSize({ width: 390, height: 860 });
  await page.goto(`/t/${treeId}/people/${child.id}`);
  await expect(page.getByRole("heading", { name: en.guardian.title })).toBeVisible();
  await look(page, "5-child-profile");

  await page.goto(`/t/${treeId}/admin/permissions`);
  await expect(page.getByRole("heading", { level: 1, name: en.familyPermissions.title })).toBeVisible();
  await page.getByRole("button", { name: "Ask the parent of Anaya Menon" }).click();
  const share = page.getByRole("link", { name: /Share on WhatsApp/ });
  const message = decodeURIComponent((await share.getAttribute("href"))!.slice("https://wa.me/?text=".length));
  expect(message).not.toContain("Anaya");
  const link = /\/guardian#[\w-]+/.exec(message)![0];
  await look(page, "6-family-permissions");

  const theirs = await browser.newContext({ baseURL: baseURL!, viewport: { width: 390, height: 860 } });
  await registerVerified(theirs, baseURL!, uniqueEmail("mother"), "Latha Nair");
  const mother = await theirs.newPage();
  await mother.goto(link);
  await expect(mother.getByText(/Ravi Menon added Anaya Menon to the private family tree/)).toBeVisible();
  await mother.getByRole("button", { name: en.guardian.agree }).click();
  await expect(mother.getByText(en.onboarding.consent.required)).toBeVisible();
  await mother.getByRole("checkbox", { name: /I am this child's parent or lawful guardian/ }).check();
  await mother.getByRole("checkbox", { name: new RegExp(`^${en.claimLink.adult}`) }).check();
  await look(mother, "7-guardian");
  await mother.getByRole("button", { name: en.guardian.agree }).click();
  await expect(mother.getByText(en.guardian.sent).first()).toBeVisible();
  await mother.goto("/");
  await expect(mother.getByRole("link", { name: /Menon parivar/ })).toHaveCount(0);

  await page.goto(`/t/${treeId}/admin/claims`);
  await expect(page.getByText(en.claims.guardianExplain)).toBeVisible();
  await look(page, "8-confirm");
  await page.getByRole("button", { name: en.claims.guardianConfirm }).click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  await page.goto(`/t/${treeId}/people/${child.id}`);
  await expect(page.getByText(/Latha Nair agreed as parent or guardian/)).toBeVisible();

  await mother.goto("/account#permissions");
  await mother.getByRole("button", { name: "Take back: Anaya Menon" }).click();
  await mother.getByRole("dialog").getByRole("button", { name: en.permissions.takeBack }).click();
  await expect(mother.getByRole("button", { name: "Take back: Anaya Menon" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: en.guardian.title })).toBeVisible();
  await theirs.close();
});

test("a relative's withheld details are hidden from others in the page", async ({ page, browser, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Rao parivar");
  const meera = await createPerson(ctx, baseURL!, treeId, "Meera", "Rao", { profile_status: "living", mother_tongue: "Telugu" });
  await api(ctx, "PUT", `/trees/${treeId}/people/${meera.id}/privacy`, { privacy_level: "TREE_MEMBERS", field_privacy: { heritage: "TREE_MEMBERS" } }, baseURL!);
  const claim = await api<{ url: string }>(ctx, "POST", `/trees/${treeId}/people/${meera.id}/claim-invites`, { offered_role: "VIEWER" }, baseURL!);
  const theirs = await browser.newContext({ baseURL: baseURL! });
  await registerVerified(theirs, baseURL!, uniqueEmail("meera"), "Meera Rao");
  await giveConsent(theirs, baseURL!, ["contact", "birth_details", "photo", "messages"]);
  const st = await api<{ version: string }>(theirs, "GET", "/consent-statements/profile_claim?lang=en", undefined, baseURL!);
  await api(theirs, "POST", `/claim-invites/${claim.url.split("#")[1]}/accept`, { consent_version: st.version, language: "en", confirm_adult: true }, baseURL!);
  const [c] = await api<{ id: string }[]>(ctx, "GET", `/trees/${treeId}/claims`, undefined, baseURL!);
  await api(ctx, "POST", `/trees/${treeId}/claims/${c.id}/approve`, {}, baseURL!);

  const cousin = await browser.newContext({ baseURL: baseURL! });
  const email = uniqueEmail("cousin");
  await registerVerified(cousin, baseURL!, email, "Cousin");
  const inv = await api<{ token: string }>(ctx, "POST", `/trees/${treeId}/invitations`, { email, roles: ["VIEWER"] }, baseURL!);
  await api(cousin, "POST", `/invitations/${inv.token}/accept`, {}, baseURL!);
  const p = await cousin.newPage();
  await p.goto(`/t/${treeId}/people/${meera.id}`);
  await expect(p.getByRole("heading", { level: 1, name: "Meera Rao" })).toBeVisible();
  await expect(p.getByText("Telugu")).toHaveCount(0);
  await expect(p.getByText(/hidden|private/i).first()).toBeVisible();
  await theirs.close();
  await cousin.close();
});
