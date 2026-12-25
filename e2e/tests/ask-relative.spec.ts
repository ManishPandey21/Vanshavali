import { expect, test, type Page } from "@playwright/test";
import { api, createPerson, registerWithTree } from "./helpers";

/**
 * ADR-0044: a member asks one question by WhatsApp; an elder answers on a phone without an account;
 * the member reads the answer and adds it to the profile. Set VSH_E2E_SHOTS to keep screenshots.
 */
const SHOTS = process.env.VSH_E2E_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

for (const width of [390, 1280]) {
  test(`ask on WhatsApp, answer without an account, add to the profile (${width}px)`, async ({ page, context, browser, baseURL }) => {
    await page.setViewportSize({ width, height: 844 });
    const { treeId } = await registerWithTree(context, baseURL!, "Iyer parivar", "Asha Iyer");
    const me = await createPerson(context, baseURL!, treeId, "Asha", "Iyer", { profile_status: "living", sex_at_birth: "female" });
    const papa = await createPerson(context, baseURL!, treeId, "Suresh", "Iyer", { profile_status: "living", sex_at_birth: "male" });
    const dada = await createPerson(context, baseURL!, treeId, "Ramesh", "Iyer", { profile_status: "deceased", sex_at_birth: "male" });
    for (const [a, b] of [[papa, me], [dada, papa]])
      await api(context, "POST", `/trees/${treeId}/relationships`, { person_a_id: a.id, person_b_id: b.id, type: "biological_parent" }, baseURL);
    const claim = await api<{ id: string }>(context, "POST", `/trees/${treeId}/people/${me.id}/claims`, {}, baseURL);
    await api(context, "POST", `/trees/${treeId}/claims/${claim.id}/approve`, {}, baseURL);

    // ---- one suggested question at a time; the first is about Papa himself, so skip to Dada
    await page.goto(`/t/${treeId}/questions`);
    await expect(page.getByRole("heading", { name: /When was .* born\?/ })).toBeVisible();
    await shot(page, `${width}-1-suggested`);
    await noSidewaysScroll(page);
    while (!(await page.getByText("Ramesh Iyer").isVisible())) await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: /^Ask .*on WhatsApp$/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Who will you ask? (optional)").fill("Papa");
    await dialog.getByLabel(/What should we call/).fill("Dada");
    await expect(dialog.getByText("When was Dada born?")).toBeVisible();
    await shot(page, `${width}-2-ask`);
    await dialog.getByRole("button", { name: "Make the message" }).click();
    const whatsapp = dialog.getByRole("link", { name: /Ask on WhatsApp/ });
    await expect(whatsapp).toBeVisible();
    await expect(whatsapp).toHaveCSS("background-color", "rgb(31, 122, 77)");
    await expect(whatsapp).toHaveCSS("font-size", "18px");
    await shot(page, `${width}-3-message`);
    const message = decodeURIComponent((await whatsapp.getAttribute("href"))!.slice("https://wa.me/?text=".length));
    expect(message).toContain("Namaste Papa");
    expect(message).not.toContain("Iyer");
    const link = message.match(/https?:\/\/\S+\/answer#[\w-]+/)![0];
    const token = link.split("#")[1];
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(/Asked Papa/)).toBeVisible();

    // ---- the elder, on their own phone, signed in to nothing
    const phone = await browser.newContext({ baseURL, viewport: { width: width === 390 ? 360 : 1280, height: 780 } });
    const elder = await phone.newPage();
    const urls: string[] = [];
    elder.on("request", (r) => urls.push(r.url()));
    await elder.goto(link.replace(/^https?:\/\/[^/]+/, ""));
    await expect(elder.getByRole("heading", { name: "When was Dada born?" })).toBeVisible();
    await expect(elder.getByText("Asha Iyer is asking for the family tree “Iyer parivar”")).toBeVisible();
    await expect(elder.getByText("Ramesh")).toHaveCount(0);
    await noSidewaysScroll(elder);
    await shot(elder, `${width}-4-answer`);
    await elder.getByLabel("I don't remember exactly").check();
    await elder.getByLabel("About which year?").fill("1932");
    await elder.getByLabel("Your name").fill("Suresh");
    await shot(elder, `${width}-5-answer-about`);
    await noSidewaysScroll(elder);
    for (const el of await elder.locator("main button, main input:not([type=checkbox]), main select, main a").all())
      expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await elder.getByRole("button", { name: "Send" }).click();
    await expect(elder.getByRole("heading", { name: "Thank you!" })).toBeVisible();
    await expect(elder.getByRole("link", { name: "Create a free account" })).toHaveAttribute("href", "/register");
    await shot(elder, `${width}-6-thanks`);
    expect(urls.filter((u) => u.split("#")[0].includes(token))).toEqual([]); // never in a request address
    // the link works once
    await elder.reload();
    await expect(elder.getByRole("heading", { name: "Already answered" })).toBeVisible();
    await expect(elder.getByText("Dada")).toHaveCount(0);
    await phone.close();

    // ---- the asker is told in the app, reads the answer and adds it
    const inbox = await api<{ items: { kind: string }[] }>(context, "GET", `/trees/${treeId}/inbox`, undefined, baseURL);
    expect(inbox.items[0].kind).toBe("question_answered");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Answers to read" })).toBeVisible();
    await expect(page.getByText(/1932/)).toBeVisible();
    await shot(page, `${width}-7-inbox`);
    await noSidewaysScroll(page);
    await page.getByRole("button", { name: "Add to the profile" }).click();
    await expect(page.getByText("Added to Ramesh Iyer's profile.").first()).toBeVisible();
    await page.goto(`/t/${treeId}/people/${dada.id}`);
    await expect(page.getByText(/1932/).first()).toBeVisible();
  });
}

test("the answer page speaks Hindi when the asker chose it, and explains a broken link", async ({ page, context, browser, baseURL }) => {
  const { treeId } = await registerWithTree(context, baseURL!, "शर्मा परिवार", "आशा");
  const p = await createPerson(context, baseURL!, treeId, "रमेश", "शर्मा", { profile_status: "deceased" });
  const q = await api<{ url: string }>(context, "POST", `/trees/${treeId}/questions`, { person_id: p.id, kind: "memory", subject_label: "दादाजी", language: "hi" }, baseURL);
  const phone = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  const elder = await phone.newPage();
  await elder.goto(`/answer${new URL(q.url).hash}`);
  await expect(elder.getByRole("heading", { name: "दादाजी के बारे में आपको क्या याद है?" })).toBeVisible();
  await noSidewaysScroll(elder);
  await shot(elder, "390-8-answer-hi");
  await phone.close();
  await page.goto("/answer#not-a-real-link-000000");
  await expect(page.getByRole("heading", { name: "This link does not work" })).toBeVisible();
});
