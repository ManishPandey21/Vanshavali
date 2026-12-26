import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, api, createPerson, latestMail, openVerificationLink, registerWithTree, renderTextPng, uniqueEmail, openActions, confirmNotice } from "./helpers";

/**
 * The way a relative really arrives (UX audit, journeys not tested in December 2026): the owner sends a
 * private link from a phone, the relative makes an account from it, says "This is me" and waits for
 * approval; then sees only what their role allows. Real API, real browser, nothing mocked.
 */
test.use({ viewport: { width: 390, height: 844 } });

const SHOTS = process.env.VSH_E2E_SHOTS;
async function look(page: Page, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `sideways scroll: ${name}`).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/joins-${name}.png` });
}

test("a relative joins from a WhatsApp link, is approved, and adds a photo", async ({ page, browser, baseURL }) => {
  const { treeId } = await registerWithTree(page.context(), baseURL!, "Joshi parivar", "Arun Joshi");
  const sunita = await createPerson(page.context(), baseURL!, treeId, "Sunita", "Joshi", { profile_status: "living" });

  // the owner makes the link and it opens WhatsApp with a message that names nobody
  await page.goto(`/t/${treeId}/invite`);
  await page.getByRole("button", { name: "Invite Sunita Joshi" }).click();
  await page.getByRole("checkbox", { name: /Let them add relatives too/ }).check();
  await page.getByRole("button", { name: /Create a private link/ }).click();
  const href = (await page.getByRole("link", { name: /Share on WhatsApp/ }).getAttribute("href"))!;
  const message = decodeURIComponent(new URL(href).searchParams.get("text")!);
  expect(message).not.toMatch(/Sunita|Joshi/);
  await look(page, "1-link");
  const link = /https?:\/\/[^/\s]+(\/claim#\S+)/.exec(message)![1];

  // the relative is not signed in: they make an account and come back to the same link
  const theirs = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const p = await theirs.newPage();
  await p.goto(link);
  await expect(p.getByRole("link", { name: "Create account" })).toBeVisible();
  await look(p, "2-opened");
  await p.getByRole("link", { name: "Create account" }).click();
  const email = uniqueEmail("sunita");
  await p.getByLabel("Your name").fill("Sunita Joshi");
  await p.getByLabel("Email").fill(email);
  await p.getByLabel(/^Password/).fill(PASSWORD);
  await p.getByRole("button", { name: "Create account" }).click();
  await expect(p.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await openVerificationLink(p, email, { notice: false }); // the link comes first; the notice waits at the door of the trees
  await expect(p.getByText(/“?Sunita Joshi”?/).first()).toBeVisible();
  await expect(p.getByRole("button", { name: "This is me: join the family" })).toBeVisible();
  await look(p, "3-claim");
  for (const box of await p.locator("form").getByRole("checkbox").all()) await box.check();
  await p.getByRole("button", { name: "This is me: join the family" }).click();
  await expect(p.getByText(/Your request has been sent/).first()).toBeVisible();

  // nothing is visible before approval
  expect((await theirs.request.get(`${baseURL}/api/v1/trees/${treeId}/people`)).status()).toBeGreaterThanOrEqual(403);

  // the owner is told, and approves
  await page.goto(`/t/${treeId}`);
  await page.getByRole("banner").getByRole("button", { name: /1 .*notification|notifications?.* 1/i }).click();
  await look(page, "4-bell");
  await page.getByRole("link", { name: /Sunita Joshi says the profile of Sunita Joshi is theirs/ }).click();
  await expect(page).toHaveURL(/admin\/claims$/);
  await expect(page.getByText("Requested by Sunita Joshi")).toBeVisible();
  await look(page, "5-approve");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved").first()).toBeVisible();

  expect((await latestMail(email, "claim_approved")).text).not.toMatch(/Joshi parivar/);

  // the relative is in, is centred on themselves, and can contribute but not administer
  await p.goto(`/t/${treeId}/tree`);
  await confirmNotice(p);
  await expect(p.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(p.getByRole("button", { name: /^Sunita Joshi/ })).toBeVisible();
  await look(p, "6-their-tree");
  await p.goto(`/t/${treeId}/people/${sunita.id}`);
  await expect(p.getByRole("heading", { name: "Sunita Joshi", level: 1 })).toBeVisible();
  await openActions(p);
  await expect(p.getByRole("button", { name: "Remove from tree" })).toBeVisible();
  await expect(p.getByRole("button", { name: /^Delete/ })).toHaveCount(0);
  await p.goto(`/t/${treeId}/admin/members`);
  await expect(p.getByRole("button", { name: /Invite someone/ })).toHaveCount(0);

  // they add their own photo from the profile
  const png = await renderTextPng(browser, ["Sunita, 1984"]);
  await p.goto(`/t/${treeId}/people/${sunita.id}`);
  const chooser = p.waitForEvent("filechooser");
  await p.getByRole("button", { name: "Add photo" }).click();
  const direct = await Promise.race([chooser, p.getByRole("dialog").waitFor().then(() => null)]);
  if (direct) await direct.setFiles({ name: "sunita.png", mimeType: "image/png", buffer: png });
  else await p.getByRole("dialog").locator('input[type="file"]').first().setInputFiles({ name: "sunita.png", mimeType: "image/png", buffer: png });
  await look(p, "7-photo");
  await p.getByRole("dialog").getByRole("button", { name: "Add photo" }).click();
  // the photo can be framed at once; saving it as it is keeps the original
  await p.getByRole("dialog", { name: "Move and zoom the photo" }).getByRole("button", { name: "Save photo" }).click();
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await expect(p.getByRole("button", { name: "Change photo" }).first()).toBeVisible();
  await look(p, "8-with-photo");
  await theirs.close();
});

test("two records of one person are merged side by side, and the merge is undone", async ({ page, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Kulkarni parivar");
  const born = { birth: { date: { precision: "exact", year: 1931, month: 5, day: 2 } }, profile_status: "deceased" };
  await createPerson(ctx, baseURL!, treeId, "Vasant", "Kulkarni", born);
  await createPerson(ctx, baseURL!, treeId, "Vasanth", "Kulkarni", born);
  const names = async () => (await api<{ items: { display_name: string }[] }>(ctx, "GET", `/trees/${treeId}/people`, undefined, baseURL!)).items.length;

  await page.goto(`/t/${treeId}/duplicates`);
  await expect(page.getByRole("button", { name: /Compare & merge/ }).first()).toBeVisible();
  await look(page, "9-duplicates");
  await page.getByRole("button", { name: /Compare & merge/ }).first().click();
  await page.getByRole("dialog").getByRole("radio").first().check();
  await expect(page.getByText("What will change")).toBeVisible();
  await look(page, "10-merge");
  await page.getByRole("dialog").getByRole("button", { name: "Merge these records" }).click();
  await expect(page.getByText(/Merged into Vasanth? Kulkarni/).first()).toBeVisible();
  expect(await names()).toBe(1);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).last().click();

  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect(page.getByText(/undone \d/).first()).toBeVisible();
  await expect.poll(names).toBe(2);
});
