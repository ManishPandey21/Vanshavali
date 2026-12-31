import { expect, test, type Page } from "@playwright/test";
import { addRelative, api, attest, createPerson, openActions, registerVerified, registerWithTree, renderTextPng, uniqueEmail } from "./helpers";

/**
 * The family-facing side of the December 2026 UX audit: one person, the people list, events,
 * documents, search and history. Item numbers refer to that audit.
 */
const LONG = "Venkatasubramaniaramakrishnana"; // 30 letters, one word
const HINDI = "सत्यनारायणमूर्तिवेंकटसुब्रह्मण्यम";
const year = (y: number) => ({ birth: { date: { precision: "year_only", year: y } } });
const noSideways = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const region = (page: Page) => page.getByRole("region", { name: "Life details" });
const parentOf = (page: Page, baseURL: string, treeId: string, a: { id: string }, b: { id: string }) =>
  api(page.context(), "POST", `/trees/${treeId}/relationships`, { person_a_id: a.id, person_b_id: b.id, type: "biological_parent" }, baseURL);

for (const width of [360, 390]) {
  test(`long names wrap and never push the page sideways at ${width}px (14)`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 844 });
    const ctx = page.context();
    const { treeId } = await registerWithTree(ctx, baseURL!, "Rao parivar");
    const people = [];
    for (const n of ["Satyanarayanamurthy", LONG, HINDI]) people.push(await createPerson(ctx, baseURL!, treeId, n, "Rao", { profile_status: "living" }));
    await parentOf(page, baseURL!, treeId, people[1], people[2]);
    for (const p of people) {
      for (const tab of ["", "?tab=family", "?tab=history"]) {
        await page.goto(`/t/${treeId}/people/${p.id}${tab}`);
        const h1 = page.getByRole("heading", { level: 1 });
        await expect(h1).toContainText(p.display_name);
        const box = (await h1.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        await noSideways(page);
      }
    }
    await page.goto(`/t/${treeId}/people/${people[1].id}`);
    await openActions(page);
    await page.getByRole("button", { name: "Remove from tree" }).click();
    const dialog = page.getByRole("dialog");
    expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
    await noSideways(page);
    for (const path of ["people", `search?q=${LONG}`, `tree/${people[1].id}`, `people/new?relativeTo=${people[1].id}`]) {
      await page.goto(`/t/${treeId}/${path}`);
      await expect(page.getByText(LONG).first()).toBeAttached();
      await noSideways(page);
    }
  });
}

test("a birth in the future is refused; a child older than a parent is questioned, not refused (15)", async ({ page, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Dates parivar");
  const father = await createPerson(ctx, baseURL!, treeId, "Mohan", "Rao", { profile_status: "deceased", ...year(1950) });
  const son = await createPerson(ctx, baseURL!, treeId, "Ravi", "Rao", { profile_status: "deceased" });
  await parentOf(page, baseURL!, treeId, father, son);
  // The server takes the latest "today" on earth (UTC+14): on 31 December next year may have begun there.
  const next = new Date(Date.now() + 14 * 3_600_000).getUTCFullYear() + 1;

  await page.goto(`/t/${treeId}/people/${son.id}`);
  await region(page).getByRole("button", { name: "Add birth", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add date of birth" });
  await dialog.getByLabel("How precise is this date?").selectOption("year_only");
  await dialog.getByRole("spinbutton", { name: /^Year/ }).fill(String(next));
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("A date of birth can't be in the future.").first()).toBeVisible();

  await dialog.getByRole("spinbutton", { name: /^Year/ }).fill("1940");
  await dialog.getByRole("button", { name: "Save" }).click();
  const ask = page.getByRole("dialog", { name: "Is this date right?" });
  await expect(ask).toContainText("Ravi Rao would be older than Mohan Rao, their parent.");
  await ask.getByRole("button", { name: "Go back and check" }).click();
  await expect(dialog.getByRole("spinbutton", { name: /^Year/ })).toHaveValue("1940");
  await dialog.getByRole("button", { name: "Save" }).click();
  await ask.getByRole("button", { name: "Save anyway" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(region(page).getByText("1940")).toBeVisible();

  // "Add a relative" asks the same question before its preview
  await page.goto(`/t/${treeId}/people/${father.id}?tab=family`);
  await addRelative(page, "Another relative");
  const add = page.getByRole("dialog");
  await add.getByRole("button", { name: /^Son/ }).click();
  await add.getByLabel("Given name").fill("Gopal");
  await add.getByLabel(/^Born about/).fill("1920");
  await add.getByRole("button", { name: "Review" }).click();
  await expect(ask).toContainText("This child would be older than Mohan Rao, their parent.");
  await ask.getByRole("button", { name: "Save anyway" }).click();
  await expect(add.getByRole("button", { name: "Confirm and add" })).toBeVisible();

  // the server holds the same line for every other way in
  const csrf = (await ctx.cookies()).find((c) => c.name === "vsh_csrf")?.value ?? "";
  const res = await ctx.request.post(`${baseURL}/api/v1/trees/${treeId}/people`, {
    data: { names: [{ given_name: "Future", is_preferred: true }], ...year(next) },
    headers: { "X-CSRF-Token": csrf },
  });
  expect(res.status()).toBe(422);
  expect((await res.json()).error.code).toBe("birth_in_future");
});

test("a person's page: two actions, the rest under …, a pencil on every fact (16, 39)", async ({ page, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Header parivar", "Asha Rao");
  const other = await createPerson(ctx, baseURL!, treeId, "Mohan", "Rao", { profile_status: "living" });
  await page.goto(`/t/${treeId}/people/${other.id}`);
  const main = page.getByRole("main");
  await expect(main.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "View in tree" })).toBeVisible();
  await expect(main.getByText("This is me")).toHaveCount(0);
  await expect(main.getByText("How are we related?")).toHaveCount(0);
  await openActions(page);
  for (const name of [/How are we related/, /Ask a relative/, /Remove from tree/]) await expect(main.getByRole("link", { name }).or(main.getByRole("button", { name })).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Profile actions" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Remove from tree" })).toHaveCount(0);
  // no edit mode: one tap on a row's pencil opens just that fact
  const pencils = region(page).locator("dl").getByRole("button");
  expect(await pencils.count()).toBeGreaterThanOrEqual(6);
  for (const b of await pencils.all()) {
    const box = (await b.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await region(page).getByRole("button", { name: "Edit: Occupation" }).click();
  await expect(page.getByRole("dialog").getByLabel("Occupation")).toBeFocused();
});

test("closing a form with changes asks before throwing them away (46)", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { treeId } = await registerWithTree(page.context(), baseURL!, "Prompt parivar");
  const p = await createPerson(page.context(), baseURL!, treeId, "Mohan", "Rao");
  await page.goto(`/t/${treeId}/people/${p.id}`);
  await region(page).getByRole("button", { name: "Edit: Occupation" }).click();
  const field = page.getByRole("dialog").getByLabel("Occupation");
  await field.fill("Farmer");
  const close = page.getByRole("dialog").getByRole("button", { name: "Close" });
  const box = (await close.boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(page.getByRole("button", { name: "Discard" })).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(field).toHaveValue("Farmer");
  await close.click();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(region(page).getByText("Farmer")).toHaveCount(0);
});

test("the header search suggests people, told apart by their parents (42, 43)", async ({ page, baseURL }) => {
  const { treeId } = await registerWithTree(page.context(), baseURL!, "Search parivar");
  const a = await createPerson(page.context(), baseURL!, treeId, "Deepak", "Joshi", { sex_at_birth: "male" });
  await createPerson(page.context(), baseURL!, treeId, "Deepak", "Joshi", { sex_at_birth: "male" });
  const ramesh = await createPerson(page.context(), baseURL!, treeId, "Ramesh", "Joshi");
  await parentOf(page, baseURL!, treeId, ramesh, a);
  await page.goto(`/t/${treeId}`);
  const box = page.getByRole("banner").getByRole("combobox", { name: "Search your family" });
  await box.fill("deep");
  await expect(page.getByRole("option", { name: /Deepak Joshi/ })).toHaveCount(2);
  await page.getByRole("option", { name: /Deepak Joshi.*son of Ramesh Joshi/ }).click();
  await expect(page).toHaveURL(new RegExp(`/people/${a.id}`));
  await box.fill("deep");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=deep/);
  await expect(page.getByRole("main").getByText("son of Ramesh Joshi")).toBeVisible();
});

test("on a phone the people list has one Filter button, and empty pages have no filters (44, 45)", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { treeId } = await registerWithTree(page.context(), baseURL!, "Filter parivar");
  for (const path of ["events", "documents"]) {
    await page.goto(`/t/${treeId}/${path}`);
    await expect(page.getByRole("main").getByText(path === "events" ? "No events yet" : "No documents")).toBeVisible();
    await expect(page.getByRole("button", { name: "Filter", exact: true })).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("combobox")).toHaveCount(0);
  }
  await createPerson(page.context(), baseURL!, treeId, "Asha", "Rao", { profile_status: "living", ...year(1985) });
  await createPerson(page.context(), baseURL!, treeId, "Mohan", "Rao", { profile_status: "deceased" });
  await page.goto(`/t/${treeId}/people`);
  const list = page.getByRole("main").getByRole("list").filter({ hasText: "Asha Rao" });
  await expect(list.getByText("Deceased")).toBeVisible();
  await expect(list.getByText("Living")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Living", exact: true })).toBeHidden();
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await page.getByRole("button", { name: "Living", exact: true }).click();
  await expect(page.getByText("Mohan Rao")).toHaveCount(0);
  // a birth is not marked "important", yet it is there the moment the page opens
  await page.goto(`/t/${treeId}/events`);
  await expect(page.getByRole("main").getByText("Asha Rao")).toBeVisible();
});

test("the round photo can be moved and zoomed; the original and its privacy stay (48)", async ({ page, browser, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Photo parivar");
  const p = await createPerson(ctx, baseURL!, treeId, "Asha", "Rao", { profile_status: "deceased" });
  const png = await renderTextPng(browser, Array.from({ length: 10 }, () => "Asha at the fair in the summer of 1984, with everyone"));
  await page.goto(`/t/${treeId}/people/${p.id}`);
  await page.getByRole("button", { name: "Add photo" }).first().click();
  await page.getByRole("dialog").locator('input[type="file"]').first().setInputFiles({ name: "asha.png", mimeType: "image/png", buffer: png });
  await page.getByRole("dialog").getByRole("button", { name: "Add photo" }).click();
  const crop = page.getByRole("dialog", { name: "Move and zoom the photo" });
  const zoom = crop.getByRole("slider", { name: "Zoom" });
  await expect(zoom).toBeEnabled();
  const canvas = crop.locator("canvas");
  const pixels = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const start = await pixels();
  await zoom.focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect.poll(pixels).not.toBe(start);
  const zoomed = await pixels();
  const b = (await canvas.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(pixels).not.toBe(zoomed);
  await crop.getByRole("button", { name: "Save photo" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Change photo" }).first()).toBeVisible();

  type Doc = { id: string; sha256?: string; privacy_level: string; size_bytes: number; original_filename: string };
  const docs = (await api<{ items: Doc[] }>(ctx, "GET", `/trees/${treeId}/documents?category=photo`, undefined, baseURL!)).items;
  const original = docs.find((d) => d.original_filename === "asha.png")!;
  const framed = docs.find((d) => d.id !== original.id)!;
  expect(docs).toHaveLength(2);
  expect(original.size_bytes).toBe(png.length);
  expect(framed.privacy_level).toBe(original.privacy_level);
  const now = await api<{ portrait_document_id: string }>(ctx, "GET", `/trees/${treeId}/people/${p.id}`, undefined, baseURL!);
  expect(now.portrait_document_id).toBe(framed.id);
});

test("comparing two entries: whole cards to choose, differences said in words (49)", async ({ page, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Merge parivar");
  const birth = (place: string) => ({ birth: { date: { precision: "exact", year: 1931, month: 5, day: 2 }, place_as_recorded: place }, profile_status: "deceased" });
  await createPerson(ctx, baseURL!, treeId, "Vasant", "Kulkarni", birth("Pune"));
  await createPerson(ctx, baseURL!, treeId, "Vasanth", "Kulkarni", birth("Satara"));
  await page.goto(`/t/${treeId}/duplicates`);
  await page.getByRole("button", { name: /Compare & merge/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio")).toHaveCount(2);
  await expect(dialog.getByText("Different", { exact: true })).toHaveCount(4); // name and birthplace, on both cards
  await expect(dialog.getByText("2 details are different.")).toBeVisible();
  // a tap anywhere on the card chooses it
  await dialog.getByText("Satara").last().click();
  await expect(dialog.getByRole("radio", { name: /Vasanth Kulkarni/ })).toBeChecked();
});

test("history and activity say who did what, in both languages, and hide what the reader may not see (50)", async ({ page, browser, baseURL }) => {
  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "History parivar", "Asha Rao");
  const son = await createPerson(ctx, baseURL!, treeId, "Ravi", "Rao", { profile_status: "deceased" });
  const father = await createPerson(ctx, baseURL!, treeId, "Mohan", "Rao", { profile_status: "deceased" });
  await parentOf(page, baseURL!, treeId, father, son);
  await api(ctx, "PATCH", `/trees/${treeId}/people/${son.id}`, { occupation: "Farmer" }, baseURL!);

  await page.goto(`/t/${treeId}/people/${son.id}?tab=history`);
  await expect(page.getByText("You added Mohan Rao as a parent of Ravi Rao")).toBeVisible();
  await expect(page.getByText("You changed the details of Ravi Rao").first()).toBeVisible();
  await expect(page.getByText(/biological_parent/).filter({ visible: true })).toHaveCount(0);
  await page.goto(`/t/${treeId}/admin/audit`);
  await expect(page.getByText(/You connected (Mohan|Ravi) Rao and (Mohan|Ravi) Rao/)).toBeVisible();
  await expect(page.getByText("relationship.added").filter({ visible: true })).toHaveCount(0);
  await page.getByText("Details", { exact: true }).first().click();
  await expect(page.locator("code").filter({ visible: true })).toHaveCount(1);

  // the father becomes private to the admins: a member reads the history without his name
  await api(ctx, "PUT", `/trees/${treeId}/people/${father.id}/privacy`, { privacy_level: "PRIVATE_TREE_ADMINS" }, baseURL!);
  const vctx = await browser.newContext({ baseURL });
  const email = uniqueEmail("reader");
  await registerVerified(vctx, baseURL!, email, "Reader");
  const invite = await api<{ token: string }>(ctx, "POST", `/trees/${treeId}/invitations`, { email, roles: ["CONTRIBUTOR"] }, baseURL!);
  await api(vctx, "POST", `/invitations/${invite.token}/accept`, {}, baseURL!);
  await attest(vctx, baseURL!, treeId);
  await api(vctx, "PATCH", "/auth/me", { preferred_language: "hi" }, baseURL!);
  await vctx.addInitScript(() => localStorage.setItem("vsh_lang", "hi"));
  const reader = await vctx.newPage();
  await reader.goto(`/t/${treeId}/people/${son.id}?tab=history`);
  await expect(reader.getByText(/Asha Rao ने Ravi Rao का विवरण बदला/).first()).toBeVisible();
  expect(await reader.content()).not.toContain("Mohan");
  const raw = await vctx.request.get(`${baseURL}/api/v1/trees/${treeId}/people/${son.id}/history`);
  expect(raw.status()).toBe(200);
  expect(await raw.text()).not.toContain("Mohan");
  await vctx.close();
});
