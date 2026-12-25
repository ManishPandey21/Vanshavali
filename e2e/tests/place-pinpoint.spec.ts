import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { api, registerWithTree } from "./helpers";

/**
 * India Post details and pinpointing a place on a street map (ADR-0038), on a phone-sized screen,
 * against the real API and the SYNTHETIC geography fixture (PIN 212402: Phulpur S.O has a point,
 * Rampur B.O has none). Map tiles are served locally: the test never reaches OpenStreetMap, but it
 * checks what the browser would have sent there.
 */
test.use({ viewport: { width: 390, height: 844 } });

// a 1×1 PNG: Leaflet stretches it over the 256 px tile
const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("choose a post office from a PIN, then pinpoint the house on the street map", async ({ page, baseURL }) => {
  const tileReferers: (string | undefined)[] = [];
  const zooms = new Set<number>();
  const outside: string[] = [];
  await page.route("https://tile.openstreetmap.org/**", async (route) => {
    tileReferers.push((await route.request().headerValue("referer")) ?? undefined);
    zooms.add(Number(new URL(route.request().url()).pathname.split("/")[1]));
    await route.fulfill({ status: 200, contentType: "image/png", body: TILE });
  });
  page.on("request", (r) => {
    const host = new URL(r.url()).hostname;
    if (!["localhost", "127.0.0.1", "tile.openstreetmap.org"].includes(host) && !r.url().startsWith("data:")) outside.push(r.url());
  });

  const ctx = page.context();
  const { treeId } = await registerWithTree(ctx, baseURL!, "Shukla parivar");
  await page.goto(`/t/${treeId}/places`);
  await page.getByRole("button", { name: "Add a place" }).click();
  const dialog = page.getByRole("dialog");

  // India Post's details: the office fills locality, district and state, and sets the map's start
  await dialog.getByLabel("PIN code").fill("212402");
  const offices = dialog.getByRole("group", { name: "Post offices for PIN 212402" });
  await offices.getByRole("button", { name: /^Use Phulpur S\.O: .*start the map there/ }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Filled from India Post (Phulpur S.O)" })).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Name", exact: true })).toHaveValue("Phulpur");
  await expect(dialog.getByRole("textbox", { name: "Village / town / city" })).toHaveValue("Phulpur");
  await expect(dialog.getByRole("textbox", { name: "District" })).toHaveValue("Prayagraj");
  await expect(dialog.getByText(/That is the post office's location, not necessarily your village or house/)).toBeVisible();

  // nothing is loaded from the provider before the user agrees
  await dialog.getByRole("button", { name: "Find on map" }).click();
  await expect(dialog.getByText(/tile\.openstreetmap\.org\. It will see your internet address/)).toBeVisible();
  expect(tileReferers).toEqual([]);
  await dialog.getByRole("button", { name: "Show street map" }).click();
  const map = dialog.getByRole("application", { name: /Street map/ });
  await expect(map).toBeVisible();
  await expect.poll(() => tileReferers.length).toBeGreaterThan(0);

  // at the office's zoom the point would be approximate; zoom to street level, then move a little
  await expect(dialog.getByText(/zoom in to street level/)).toBeVisible();
  // one step at a time: a click during a zoom animation is dropped, so wait for each to settle
  await expect(map).toHaveAttribute("data-zoom", "15"); // the office's view
  await map.getByRole("button", { name: "Zoom in" }).click();
  await expect(map).toHaveAttribute("data-zoom", "16");
  await map.getByRole("button", { name: "Zoom in" }).click();
  await expect(map).toHaveAttribute("data-zoom", "17");
  expect([...zooms]).toEqual(expect.arrayContaining([15, 16, 17]));
  await expect(dialog.getByText(/street level: will be saved as exact/)).toBeVisible();
  const box = (await map.boundingBox())!;
  await map.click({ position: { x: box.width / 2 + 60, y: box.height / 2 - 30 } }); // a tap brings that spot to the centre
  await expect(dialog.getByText(/^Centre 25\.55\d+, 82\.09\d+/)).toBeVisible();
  const axe = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await dialog.getByRole("button", { name: "Use this point" }).click();
  await expect(map).toBeHidden();

  const lat = Number(await dialog.getByRole("textbox", { name: "Latitude" }).inputValue());
  const lng = Number(await dialog.getByRole("textbox", { name: "Longitude" }).inputValue());
  expect(lat).toBeGreaterThan(25.55);
  expect(lng).toBeGreaterThan(82.09);
  await dialog.getByRole("combobox", { name: "Type" }).selectOption("ancestral_house");
  await expect(dialog.getByRole("note")).toContainText("This exact point can show where a family lives");
  await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Shukla haveli");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const places = await api<{ items: { canonical_name: string; latitude: number; longitude: number; location_precision: string; geocoding_source: string; locality: string; lgd_code: string | null }[] }>(ctx, "GET", `/trees/${treeId}/places`, undefined, baseURL!);
  const saved = places.items.find((p) => p.canonical_name === "Shukla haveli")!;
  expect(saved).toMatchObject({ location_precision: "exact", geocoding_source: "Pinned on a street map by a family member, starting from India Post: Phulpur S.O, PIN 212402", locality: "Phulpur", lgd_code: null });
  expect(saved.latitude).toBeCloseTo(lat, 6);
  expect(saved.longitude).toBeCloseTo(lng, 6);

  // the tile provider got the site's origin as referrer, never a page path or tree id
  const origin = new URL(baseURL!).origin + "/";
  expect(new Set(tileReferers)).toEqual(new Set([origin]));
  expect(outside).toEqual([]);
});

test("an office without a point fills India Post's details and offers no map start", async ({ page, baseURL }) => {
  const { treeId } = await registerWithTree(page.context(), baseURL!, "Tiwari parivar");
  await page.goto(`/t/${treeId}/places`);
  await page.getByRole("button", { name: "Add a place" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("PIN code").fill("212402");
  await dialog.getByRole("button", { name: /^Use Rampur B\.O: India Post's locality, district and state$/ }).click();
  await expect(dialog.getByRole("textbox", { name: "Village / town / city" })).toHaveValue("Rampur");
  await expect(dialog.getByRole("button", { name: /Use the post office location/ })).toHaveCount(0);
  await expect(dialog.getByRole("textbox", { name: "Where the location came from" })).toHaveValue("India Post: Rampur B.O, PIN 212402");
});
