import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { api, createPerson, openVerificationLink, PASSWORD, pickPerson, registerWithTree, uniqueEmail } from "./helpers";

/**
 * ADR-0045: voice memories recorded from a (simulated) microphone, transcripts, cutting an album page
 * into prints, and names placed by hand. Real API, real MediaRecorder, nothing mocked.
 */
test.use({
  launchOptions: {
    ...(process.env.VSH_E2E_CHROMIUM_PATH ? { executablePath: process.env.VSH_E2E_CHROMIUM_PATH } : {}),
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  },
});

const SHOTS = process.env.VSH_E2E_SHOTS;
async function look(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}
async function sound(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "sideways scroll").toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}
/** An album page with two prints on it: a red one on the upper left, a blue one on the lower right. */
async function albumPage(browser: Browser): Promise<Buffer> {
  const p = await browser.newPage({ viewport: { width: 1200, height: 1600 } });
  await p.setContent(`<body style="margin:0;background:#d8c7a0"><style>div{position:absolute;color:#fff;font:60px sans-serif;border:12px solid #fff;box-sizing:border-box;padding:20px}</style>
    <div style="left:120px;top:160px;width:600px;height:480px;background:#a33">Wedding</div><div style="left:480px;top:960px;width:600px;height:480px;background:#336">School</div></body>`);
  const png = await p.screenshot({ type: "png" });
  await p.close();
  return png;
}

test("record a story, listen to it, and write down the words", async ({ context, page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { treeId } = await registerWithTree(context, baseURL!, "Verma parivar", "Asha Verma");
  const dadi = await createPerson(context, baseURL!, treeId, "Savitri", "Verma", { profile_status: "deceased" });
  await page.goto(`/t/${treeId}/people/${dadi.id}/memories`);
  await expect(page.getByText("Before you record someone, please ask them")).toBeVisible();
  await expect(page.getByText("No voice memories yet.")).toBeVisible();
  await sound(page);
  await look(page, "voice-390-start");

  await page.getByRole("button", { name: "Record a story" }).click();
  await expect(page.getByRole("timer")).toHaveText("00:03", { timeout: 15_000 });
  await look(page, "voice-390-recording");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText("It is not saved yet.")).toBeVisible();
  // the length of a browser recording is worked out before it is saved
  const before = page.getByLabel("Listen to your recording", { exact: true }).last();
  await expect.poll(() => before.evaluate((a: HTMLAudioElement) => a.duration)).toBeLessThan(10);
  await page.getByRole("textbox", { name: /Name of this recording/ }).fill("How we came from Lahore");
  await page.getByRole("radio", { name: "All family members" }).check();
  await sound(page);
  await look(page, "voice-390-save");
  await page.getByRole("button", { name: "Save recording" }).click();
  await expect(page.getByText("“How we came from Lahore” is saved.").first()).toBeVisible();

  const item = page.getByRole("list", { name: "Recordings" }).getByRole("listitem");
  await expect(item.getByText(/Saved by Asha Verma on/)).toBeVisible();
  await item.getByRole("button", { name: "Listen to How we came from Lahore" }).click();
  const player = item.locator("audio");
  await expect.poll(() => player.evaluate((a: HTMLAudioElement) => a.currentTime), { timeout: 15_000 }).toBeGreaterThan(0.5);

  await item.getByRole("button", { name: "Write down what is said" }).click();
  await item.getByRole("textbox", { name: "What is said" }).fill("हम 1947 में लाहौर से आए थे।");
  await item.getByRole("button", { name: "Save the words" }).click();
  await expect(item.getByText("हम 1947 में लाहौर से आए थे।")).toBeVisible();
  await sound(page);
  await look(page, "voice-390-list");
  const docs = await api<{ items: { mime_type: string; category: string; links: { target_id: string }[] }[] }>(context, "GET", `/trees/${treeId}/documents`, undefined, baseURL);
  expect(docs.items.map((d) => [d.category, d.mime_type, d.links[0].target_id])).toEqual([["audio", "audio/webm", dadi.id]]);
});

test("a blocked microphone is explained and a recording can be added instead", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  const { treeId } = await registerWithTree(context, baseURL!, "Blocked parivar");
  const p = await createPerson(context, baseURL!, treeId, "Ram", "Lal");
  await page.goto(`/t/${treeId}/people/${p.id}/memories`);
  await page.getByRole("button", { name: "Record a story" }).click();
  await expect(page.getByRole("alert")).toContainText("The microphone is blocked for this site");
  // one second of silence as a WAV file
  const wav = Buffer.alloc(44 + 8000);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + 8000, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(8000, 40);
  wav.fill(128, 44);
  await page.locator('input[type="file"]').setInputFiles({ name: "nana.wav", mimeType: "audio/wav", buffer: wav });
  await page.getByRole("button", { name: "Save recording" }).click();
  await expect(page.getByRole("heading", { name: "nana" })).toBeVisible();
  await context.close();
});

test("cut an album page into prints, name the people, and place a face", async ({ context, page, browser, baseURL }) => {
  const { treeId } = await registerWithTree(context, baseURL!, "Album parivar");
  const kamla = await createPerson(context, baseURL!, treeId, "Kamla", "Verma", { profile_status: "deceased" });
  await createPerson(context, baseURL!, treeId, "Mohan", "Verma", { profile_status: "deceased" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/t/${treeId}/album-scan?person=${kamla.id}`);
  await expect(page.getByRole("heading", { name: "Scan an album page" })).toBeVisible();
  await sound(page);
  await page.locator('input[type="file"]:not([capture])').setInputFiles({ name: "page.png", mimeType: "image/png", buffer: await albumPage(browser) });

  // first print: drawn with the pointer
  const area = page.getByTestId("album-page");
  await expect(page.getByRole("button", { name: "Add a box" })).toBeEnabled();
  await area.scrollIntoViewIfNeeded();
  const r = (await area.boundingBox())!;
  await page.mouse.move(r.x + r.width * 0.12, r.y + r.height * 0.12);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * 0.4, r.y + r.height * 0.3, { steps: 4 });
  await page.mouse.move(r.x + r.width * 0.58, r.y + r.height * 0.38, { steps: 4 });
  await page.mouse.up();
  const first = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Picture 1" }) });
  await expect(first).toBeVisible();

  // second print: no pointer at all, a box and its four numbers
  await page.getByRole("button", { name: "Add a box" }).click();
  const second = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Picture 2" }) });
  await second.getByText("Set the edges with numbers").click();
  for (const [edge, value] of [["Right edge", "90"], ["Bottom edge", "90"], ["Left edge", "40"], ["Top edge", "60"]]) {
    await second.getByLabel(edge).fill(value);
    await second.getByLabel(edge).press("Enter");
    await expect(second.getByLabel(edge)).toHaveValue(value);
  }
  await second.getByRole("button", { name: "Turn picture 2" }).click();
  await first.getByLabel("What is this picture?").fill("Wedding in Kanpur");
  await first.getByLabel(/About which year/).fill("1965");
  await pickPerson(page, "Who is in it?", "Mohan Verma", first);
  await expect(first.getByRole("list", { name: "People in picture 1" }).getByRole("listitem")).toHaveCount(2);
  await sound(page);
  await look(page, "album-390-prints");
  await page.setViewportSize({ width: 1280, height: 900 });
  await look(page, "album-1280-prints");
  await page.getByRole("button", { name: "Save 2 photos" }).click();
  await expect(page.getByRole("heading", { name: "2 photos saved" })).toBeVisible();

  const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Wedding in Kanpur" }) });
  await card.getByRole("button", { name: "Show where Kamla Verma is" }).click();
  const photo = card.getByTestId("tagged-photo");
  await photo.scrollIntoViewIfNeeded();
  const b = (await photo.boundingBox())!;
  await page.mouse.click(b.x + b.width * 0.3, b.y + b.height * 0.5);
  await card.getByRole("button", { name: "Save: this is Kamla Verma" }).click();
  await expect(photo.getByText("Kamla Verma")).toBeVisible();
  await card.getByRole("button", { name: "Show where Mohan Verma is" }).click();
  await card.getByRole("slider", { name: "Left to right" }).fill("90");
  await card.getByRole("slider", { name: "Size of the box" }).fill("0");
  await card.getByRole("button", { name: "Save: this is Mohan Verma" }).click();
  await expect(photo.getByText("Mohan Verma")).toBeVisible();
  await sound(page);
  await look(page, "tags-1280");
  await page.setViewportSize({ width: 390, height: 844 });
  await look(page, "tags-390");
  await sound(page);

  type Doc = { id: string; title: string; category: string; document_date: unknown; links: unknown[] };
  const { items } = await api<{ items: Doc[] }>(context, "GET", `/trees/${treeId}/documents`, undefined, baseURL);
  expect(items.map((d) => [d.title, d.category, d.links.length]).sort()).toEqual([
    ["Album photo", "photo", 1],
    ["Wedding in Kanpur", "photo", 2],
  ]);
  const wedding = items.find((d) => d.title.startsWith("Wedding"))!;
  expect(wedding.document_date).toMatchObject({ precision: "circa", year: 1965 });
  const people = await api<{ display_name: string; position: { x: number; w: number | null } }[]>(context, "GET", `/trees/${treeId}/documents/${wedding.id}/people`, undefined, baseURL);
  const at = Object.fromEntries(people.map((p) => [p.display_name, p.position]));
  expect(at["Kamla Verma"].x + at["Kamla Verma"].w! / 2).toBeCloseTo(0.3, 1);
  expect(at["Mohan Verma"]).toMatchObject({ x: 0.9, w: null });

  // a viewer sees the shared names on the photo's page, with nothing to change
  await api(context, "PUT", `/trees/${treeId}/documents/${wedding.id}/sharing`, { privacy_level: "TREE_MEMBERS", confirm_wider: true }, baseURL);
  const email = uniqueEmail("viewer");
  const inv = await api<{ token: string }>(context, "POST", `/trees/${treeId}/invitations`, { email, roles: ["VIEWER"] }, baseURL);
  const { token } = inv;
  const vctx = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  await api(vctx, "POST", "/auth/register", { email, password: PASSWORD, display_name: "Viewer", preferred_language: "hi" }, baseURL);
  const vpage = await vctx.newPage();
  await openVerificationLink(vpage, email);
  await expect.poll(async () => (await vctx.cookies()).some((c) => c.name === "vsh_csrf")).toBe(true);
  await vpage.waitForLoadState("networkidle");
  await api(vctx, "POST", `/invitations/${token}/accept`, {}, baseURL);
  await vpage.goto(`/t/${treeId}/documents/${wedding.id}`);
  await expect(vpage.getByTestId("tagged-photo").getByText("Kamla Verma")).toBeVisible();
  await expect(vpage.getByRole("button", { name: /कहाँ हैं|जगह बदलें|निशान हटाएँ|Move|Show where/ })).toHaveCount(0);
  await look(vpage, "tags-390-viewer");
  await vctx.close();
});
