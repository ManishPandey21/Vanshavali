import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { api, createPerson, pickPerson, registerVerified, registerWithTree, uniqueEmail } from "./helpers";

/** What a fresh pair of eyes stumbled over around photos, the family tab, keepsakes and reminders, on a phone. */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const SHOTS = process.env.VSH_E2E_SHOTS;
const look = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

async function familyPhoto(browser: Browser): Promise<Buffer> {
  const p = await browser.newPage({ viewport: { width: 800, height: 600 } });
  await p.setContent(`<body style="margin:0;background:#8fb0c8"><style>i{position:absolute;top:180px;width:160px;height:160px;border-radius:50%;background:#e2b48c}</style><i style="left:140px"></i><i style="left:500px"></i>`);
  const jpg = await p.screenshot({ type: "jpeg" });
  await p.close();
  return jpg;
}

/** Gopal → Ravi → Asha → Leela, and Asha's brother Rohit linked directly. */
async function family(context: BrowserContext, base: string) {
  const { treeId } = await registerWithTree(context, base, "Fresh eyes");
  const [gopal, ravi, asha, leela, rohit] = [
    await createPerson(context, base, treeId, "Gopal", "Example", { profile_status: "deceased" }),
    await createPerson(context, base, treeId, "Ravi", "Example", { profile_status: "deceased" }),
    await createPerson(context, base, treeId, "Asha", "Example"),
    await createPerson(context, base, treeId, "Leela", "Example"),
    await createPerson(context, base, treeId, "Rohit", "Example"),
  ];
  const link = (a: { id: string }, b: { id: string }, type: string) => api(context, "POST", `/trees/${treeId}/relationships`, { person_a_id: a.id, person_b_id: b.id, type }, base);
  await link(gopal, ravi, "biological_parent");
  await link(ravi, asha, "biological_parent");
  await link(asha, leela, "biological_parent");
  await link(asha, rohit, "sibling");
  return { treeId, gopal, ravi, asha, leela, rohit };
}

async function viewer(browser: Browser, owner: BrowserContext, base: string, treeId: string) {
  const email = uniqueEmail("viewer");
  const { token } = await api<{ token: string }>(owner, "POST", `/trees/${treeId}/invitations`, { email, roles: ["VIEWER"] }, base);
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await registerVerified(ctx, base, email, "Viewer Bua");
  await api(ctx, "POST", `/invitations/${token}/accept`, {}, base);
  return ctx;
}

test("add a photo, name the first face in it, and see who is named as a viewer", async ({ context, page, browser, baseURL }) => {
  const { treeId } = await family(context, baseURL!);
  await page.goto(`/t/${treeId}/memories`);
  await page.getByRole("button", { name: "Add photos" }).click();
  const chooser = page.getByLabel(/Choose photos/);
  await expect(chooser).toBeFocused(); // the photo first, not the caption
  await chooser.setInputFiles({ name: "fam.jpg", mimeType: "image/jpeg", buffer: await familyPhoto(browser) });
  const thumb = page.getByTestId("chosen-photos").locator("img");
  await expect.poll(() => thumb.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await look(page, "2-thumbnail");
  await page.getByRole("button", { name: "Add photo", exact: true }).click();

  await page.getByRole("button", { name: "Open Photo 1" }).click();
  const dialog = page.getByRole("dialog", { name: "Photo 1" });
  await expect(dialog.getByRole("heading", { name: "Who is in this photo?" })).toBeInViewport();
  await dialog.getByRole("button", { name: "Name someone in this photo" }).click();
  await pickPerson(page, "Who is it?", "Asha Example", dialog);
  const photo = dialog.getByTestId("tagged-photo");
  await photo.scrollIntoViewIfNeeded();
  await expect(dialog.getByRole("button", { name: "Save: this is Asha Example" })).toBeVisible();
  const b = (await photo.boundingBox())!;
  await page.touchscreen.tap(b.x + b.width * 0.27, b.y + b.height * 0.43);
  await dialog.getByRole("button", { name: "Save: this is Asha Example" }).click();
  await expect(dialog.getByText("Now everyone in the family will know that this is Asha Example.", { exact: true })).toBeVisible();
  await expect(photo.getByText("Asha Example")).toBeVisible();
  await look(page, "1-first-face");

  await dialog.getByRole("link", { name: "Photo details and who can see it" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Photo", exact: true })).toBeVisible();
  await expect(page.getByTestId("tagged-photo")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Who is in this photo?" })).toBeVisible(); // no jump in the outline
  await expect(page.getByText(/OCR|Extracted values|Preview:/)).toHaveCount(0);

  const ctx = await viewer(browser, context, baseURL!, treeId);
  const v = await ctx.newPage();
  await v.goto(`/t/${treeId}/memories`);
  await v.getByRole("button", { name: "Open Photo 1" }).click();
  await expect(v.getByRole("list", { name: "Who is in this photo?" }).getByText("Asha Example")).toBeVisible();
  await expect(v.getByRole("button", { name: /Name someone|Move|Remove mark/ })).toHaveCount(0);
  await ctx.close();
});

test("the family comes first on the Family tab, with one way to add to it", async ({ context, page, baseURL }) => {
  const { treeId, asha } = await family(context, baseURL!);
  await page.goto(`/t/${treeId}/people/${asha.id}?tab=family`);
  await expect(page.getByRole("link", { name: /^Ravi Example/ })).toBeInViewport();
  await expect(page.getByRole("button", { name: "All lineages" })).toHaveCount(0);
  const brother = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: /^Rohit Example/ }) });
  await expect(brother.getByText("Brother or sister")).toHaveCount(1);
  await expect(brother.getByText("Sibling", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Add a relative" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Parent", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Add a parent of Asha Example" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Add a relative" })).toBeFocused();
});

test("a viewer suggests a correction, and it reaches the family's reviews", async ({ context, page, browser, baseURL }) => {
  const { treeId, asha } = await family(context, baseURL!);
  const ctx = await viewer(browser, context, baseURL!, treeId);
  const v = await ctx.newPage();
  await v.goto(`/t/${treeId}/people/${asha.id}`);
  const button = v.getByRole("button", { name: "Suggest a correction", exact: true });
  expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const flag = (await v.getByRole("button", { name: "Suggest a correction: Asha Example" }).boundingBox())!;
  expect(Math.min(flag.width, flag.height)).toBeGreaterThanOrEqual(44);
  // the menu stays on the screen wherever its button lands
  await v.getByRole("button", { name: "Profile actions" }).click();
  const item = (await v.getByRole("link", { name: "How are we related?" }).boundingBox())!;
  expect(item.x).toBeGreaterThanOrEqual(0);
  expect(item.x + item.width).toBeLessThanOrEqual(390);
  await v.keyboard.press("Escape");
  await button.click();
  await v.getByRole("textbox", { name: /What should be corrected/ }).fill("Her name is written Aasha.");
  await v.getByRole("button", { name: "Send suggestion" }).click();
  await expect(v.getByText("Your suggestion was sent. A reviewer will look at it.")).toBeVisible();
  await ctx.close();
  await page.goto(`/t/${treeId}/review`);
  await expect(page.getByText("Correction suggested for Asha Example")).toBeVisible();
});

test("poster and book start from the fullest sheet and lead to the result", async ({ context, page, baseURL }) => {
  const { treeId } = await family(context, baseURL!);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/t/${treeId}/keepsake`);
  await expect(page.getByText("Leela Example")).toBeVisible(); // three ancestors: more than anyone else
  await page.getByRole("button", { name: "Make the poster" }).click();
  await expect(page.getByRole("img", { name: "4 generations, from Leela Example back" })).toBeVisible();
  await expect(page.getByText("Framed vanshavali").last()).toBeFocused();
  // the design and a printed frame can be changed beside the finished picture, which is then drawn again
  const made = page.getByRole("dialog");
  const file = made.getByRole("link", { name: "Save picture" });
  await expect(file).toHaveAttribute("download", "vanshavali-heirloom.jpg");
  for (const [design, name] of [["Family fan", "fan.jpg"], ["Both sides", "branches.jpg"], ["Black and white", "classic.jpg"], ["Wall tree", "wall.jpg"], ["Colour half circle", "half.jpg"], ["Colour wide fan", "wide.jpg"], ["Colour circle", "circle.jpg"], ["Simple", "simple.png"]] as const) {
    await made.getByRole("combobox", { name: "Design" }).selectOption({ label: design });
    await made.getByRole("combobox", { name: "Printed frame" }).selectOption({ label: name === "fan.jpg" ? "Dark wood" : "Gold" });
    await expect(file).toHaveAttribute("download", `vanshavali-${name}`);
    await look(page, `keepsake-${name.split(".")[0]}`);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Make the book" }).click();
  const heading = page.getByRole("heading", { name: "Your family book" });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(page.getByText("5 people in this book")).toBeInViewport();
  expect((await heading.boundingBox())!.y).toBeLessThan(200);
  // finished sheets: contents and index lead to the right page, and print makes exactly one page of each
  const sheets = page.getByRole("region", { name: /^Page \d+$/ });
  await expect(sheets).toHaveCount(8);
  await sheets.nth(1).getByRole("link", { name: /^Index of names/ }).click();
  await expect(page.getByRole("heading", { name: "Index of names" })).toBeInViewport();
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(8);
  await look(page, "keepsake-book-ivory");
  await page.getByRole("radio", { name: "Gold edition" }).check();
  await expect(sheets).toHaveCount(8);
  await look(page, "keepsake-book-gold");
  await page.getByRole("radio", { name: "Colour edition" }).check();
  await expect(page.getByRole("img", { name: "Family tree of Leela Example" })).toContainText("Leela");
  await expect(sheets).toHaveCount(8);
  await look(page, "keepsake-book-colour");
  await page.getByRole("radio", { name: /^Simple White pages/ }).check();
  await expect(sheets).toHaveCount(0);
  await expect(page.getByRole("article", { name: "Family book" })).toContainText("Leela Example");
});

test("reminders: the switches first, the rest folded away", async ({ context, page, baseURL }) => {
  const { treeId } = await family(context, baseURL!);
  await page.goto(`/t/${treeId}/reminders`);
  await expect(page.getByRole("switch")).toHaveCount(2);
  await expect(page.getByRole("combobox", { name: "Time zone" })).toHaveCount(0);
  // SMS works on this server, but this reader has no number yet
  await page.getByRole("heading", { name: "How and when", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Email" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "SMS" })).toHaveCount(0);
  await page.getByRole("link", { name: "Add my number for SMS" }).click();
  await expect(page.getByRole("textbox", { name: /Phone number/ })).toBeFocused();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  // the link on the switch opens the same section
  await page.reload();
  await page.getByRole("switch", { name: /all family birthdays/ }).click();
  await page.getByRole("link", { name: "Change the time or how early" }).click();
  await expect(page.getByRole("combobox", { name: "Send at" })).toBeVisible();
});
