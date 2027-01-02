import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { api, registerWithTree } from "./helpers";

/** The public pages after the December 2026 UI/UX audit: one test per observation that needs a real browser. */

const PHONE = { width: 390, height: 844 };
const lang = (page: Page, l: "en" | "hi") => page.addInitScript((v) => localStorage.setItem("vsh_lang", v), l);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("no public page is wider than the screen, at any size, in either language, or at the largest text", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/");
  for (const l of ["en", "hi"]) {
    for (const size of ["1", "largest"]) {
      await page.evaluate(([v]) => localStorage.setItem("vsh_lang", v!), [l]);
      for (const viewport of [{ width: 360, height: 740 }, PHONE, { width: 820, height: 1180 }, { width: 1440, height: 900 }]) {
        await page.setViewportSize(viewport);
        for (const path of ["/", "/guides", "/jyotish", "/contact", "/p/no-such-family", "/nothing-here"]) {
          await page.goto(path);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          if (size === "largest") {
            await page.getByRole("contentinfo").getByRole("group").getByRole("button").last().click();
          }
          expect(await overflow(page), `${path} ${l} ${viewport.width} ${size}`).toBeLessThanOrEqual(0);
        }
      }
    }
    await page.getByRole("contentinfo").getByRole("group").getByRole("button").first().click();
  }
});

test("the hero picture fills the whole section and the words on it stay readable (item 1)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [viewport, file] of [
    [PHONE, "ganesh-tall.webp"],
    [{ width: 820, height: 1180 }, "ganesh-tablet.webp"],
    [{ width: 1024, height: 768 }, "ganesh-wide.webp"],
    [{ width: 1440, height: 900 }, "ganesh-wide.webp"],
    [{ width: 2560, height: 1300 }, "ganesh-wide.webp"],
  ] as const) {
    for (const l of ["en", "hi"]) {
      await page.setViewportSize(viewport);
      await page.goto("/");
      await page.evaluate((v) => localStorage.setItem("vsh_lang", v), l);
      await page.reload();
      const hero = page.locator("section[aria-labelledby=hero-title]");
      const img = hero.getByRole("img");
      await expect(img).toHaveAccessibleName(l === "en" ? /bronze Ganesha/ : /गणेश/);
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.currentSrc)).toContain(file);
      const picture = (await img.boundingBox())!;
      const section = (await hero.boundingBox())!;
      expect(Math.round(picture.x)).toBe(0);
      expect(picture.width).toBeGreaterThanOrEqual(section.width - 1);
      if (viewport.width >= 1024) expect(picture.height).toBeGreaterThanOrEqual(section.height - 1);

      // axe cannot judge text on a picture, so measure it: hide the words, then compare their colour
      // with the lightest pixel that was behind them.
      await page.evaluate(() => document.fonts.ready);
      const words = await hero.evaluate((el) => {
        const top = el.getBoundingClientRect().top;
        return [...el.querySelectorAll<HTMLElement>("p, h1 > span, a[href='#plant']")]
          .filter((e) => e.offsetParent)
          .map((e) => {
            const range = document.createRange();
            range.selectNodeContents(e);
            const b = range.getBoundingClientRect();
            return { text: e.textContent!, colour: getComputedStyle(e).color, x: b.x, y: b.y - top, w: b.width, h: b.height };
          });
      });
      expect(words.length).toBeGreaterThanOrEqual(6);
      await page.addStyleTag({
        content: "[aria-labelledby=hero-title] * { color: transparent !important; border-color: transparent !important } [aria-labelledby=hero-title] svg { opacity: 0 }",
      });
      const png = (await page.screenshot({ fullPage: true, clip: section })).toString("base64");
      const ratios = await page.evaluate(
        async ([src, boxes]) => {
          const shot = new Image();
          shot.src = `data:image/png;base64,${src}`;
          await shot.decode();
          const canvas = document.createElement("canvas");
          canvas.width = shot.width;
          canvas.height = shot.height;
          const g = canvas.getContext("2d")!;
          g.drawImage(shot, 0, 0);
          const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
          const lum = (d: Uint8ClampedArray, i: number) => 0.2126 * lin(d[i]!) + 0.7152 * lin(d[i + 1]!) + 0.0722 * lin(d[i + 2]!);
          const behind = boxes.map((b) => {
            const d = g.getImageData(b.x, b.y, b.w, b.h).data;
            let lightest = 0;
            for (let i = 0; i < d.length; i += 4) lightest = Math.max(lightest, lum(d, i));
            return lightest;
          });
          return boxes.map((b, k) => {
            g.fillStyle = "#000";
            g.fillRect(0, 0, 1, 1);
            g.fillStyle = b.colour;
            g.fillRect(0, 0, 1, 1);
            return { text: b.text, ratio: (lum(g.getImageData(0, 0, 1, 1).data, 0) + 0.05) / (behind[k]! + 0.05) };
          });
        },
        [png, words] as const,
      );
      for (const { text, ratio } of ratios) expect(ratio, `${l} ${viewport.width} "${text}"`).toBeGreaterThanOrEqual(4.5);
    }
  }
  // the dev server answers unknown paths with the app's HTML, so look at the type
  const old = await page.request.get("/landing/hero-tambool.webp");
  expect(old.headers()["content-type"] ?? "").not.toContain("image");
});

test("on the narrowest phones the name and the language button in the header do not touch", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  const header = page.getByRole("banner");
  const name = (await header.getByText("Vanshavali", { exact: true }).boundingBox())!;
  const button = (await header.getByText("हिन्दी", { exact: true }).filter({ visible: true }).boundingBox())!;
  expect(name.x + name.width).toBeLessThan(button.x);
});

test("colour contrast and other accessibility rules hold on the redesigned public pages", async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  for (const l of ["en", "hi"] as const) {
    for (const viewport of [PHONE, { width: 1440, height: 900 }]) {
      const ctx = await browser.newContext({ baseURL, viewport, reducedMotion: "reduce" });
      const page = await ctx.newPage();
      await lang(page, l);
      for (const path of ["/", "/guides", "/jyotish", "/contact", "/p/no-such-family"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`), `${path} ${l} ${viewport.width}`).toEqual([]);
      }
      await ctx.close();
    }
  }
});

test("English pages load no Hindi fonts, Hindi pages do (polish)", async ({ browser, baseURL }) => {
  for (const [l, expected] of [["en", false], ["hi", true]] as const) {
    const ctx = await browser.newContext({ baseURL });
    const page = await ctx.newPage();
    await lang(page, l);
    const fonts: string[] = [];
    page.on("request", (r) => r.resourceType() === "font" && fonts.push(r.url()));
    for (const path of ["/", "/guides", "/jyotish"]) {
      await page.goto(path, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
    }
    expect(fonts.length).toBeGreaterThan(0);
    expect(fonts.some((f) => /devanagari/i.test(f)), `${l}: ${fonts.join("\n")}`).toBe(expected);
    await ctx.close();
  }
});

test("the Jyotish sky can be stopped, and rests when out of sight (polish)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/jyotish");
  const endless = (state: string) =>
    page.evaluate((s) => document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity && a.playState === s).length, state);
  await expect.poll(() => endless("running")).toBeGreaterThan(0);
  expect((await endless("running")) + (await endless("paused"))).toBeLessThanOrEqual(25);
  await page.getByRole("button", { name: "Stop the moving sky" }).click();
  await expect.poll(() => endless("running")).toBe(0);
  await page.getByRole("button", { name: "Let the sky move" }).click();
  await expect.poll(() => endless("running")).toBeGreaterThan(0);
  await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
  await expect.poll(() => endless("running")).toBe(0);
});

test("on a phone the Jyotish reference lists start folded (polish)", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/jyotish");
  const list = page.getByRole("list", { name: "The twenty-seven nakshatras" });
  await expect(page.getByText("All 27 nakshatras")).toBeVisible();
  await expect(list).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(8500);
  await page.getByText("All 27 nakshatras").click();
  await expect(list.getByRole("listitem")).toHaveCount(27);
  await expect(list).toBeVisible();
});

test("printed pages are complete without scrolling first (item 65)", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize(PHONE);
  for (const path of ["/", "/guides", "/jyotish"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.emulateMedia({ media: "print", reducedMotion: "no-preference" });
    const hidden = await page.evaluate(() =>
      [...document.querySelectorAll("main [data-reveal], main .gt-node, main .gt-mark")]
        .filter((el) => getComputedStyle(el).opacity !== "1")
        .map((el) => el.textContent?.slice(0, 40)),
    );
    expect(hidden, path).toEqual([]);
    const marks = await page.evaluate(() => [...document.querySelectorAll("main .gt-mark")].filter((el) => el.checkVisibility() && getComputedStyle(el).transform === "none").length);
    expect(marks, "Son / Daughter tags keep their place on the lines").toBe(0);
    if (path === "/jyotish") await expect(page.getByRole("list", { name: "The twenty-seven nakshatras" })).toBeVisible();
    await page.emulateMedia({ media: "screen", reducedMotion: "no-preference" });
  }
});

test("long names stay whole in Try it now (item 17 and polish)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  const long = "Venkatanarasimharajuvaripeta Subrahmanyeswara Chattopadhyaya";
  for (const field of ["Your name", "Your father's name", "Your mother's name", "Your grandfather's name"]) await page.getByLabel(field).fill(long);
  const names = page.getByRole("list", { name: "Preview of your family tree" }).getByText(long);
  await expect(names).toHaveCount(4);
  for (const n of await names.all()) expect(await n.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1 && getComputedStyle(el).textOverflow !== "ellipsis")).toBe(true);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("a public family page shows a small tree of shared people only, and a way to start one's own (item 27)", async ({ browser, baseURL }) => {
  const owner = await browser.newContext({ baseURL });
  const { treeId } = await registerWithTree(owner, baseURL!, "Sharma family", "Tree Owner");
  const passedAway = (given: string, sex: string) => ({ names: [{ given_name: given, surname: "Sharma", is_preferred: true }], profile_status: "deceased", sex_at_birth: sex, privacy_level: "PUBLIC_DECEASED_ONLY" });
  const living = (given: string, sex: string) => ({ names: [{ given_name: given, surname: "Sharma", is_preferred: true }], profile_status: "living", sex_at_birth: sex });
  const grandfather = await api<{ id: string }>(owner, "POST", `/trees/${treeId}/people`, passedAway("Harish", "male"), baseURL);
  const add = (relation: string, new_person: object) => api(owner, "POST", `/trees/${treeId}/people/${grandfather.id}/relatives`, { relation, new_person }, baseURL);
  await add("spouse", passedAway("Kamala", "female"));
  await add("child", passedAway("Ramesh", "male"));
  await add("child", living("Livingson", "male"));
  const tree = await api<{ slug: string }>(owner, "PATCH", `/trees/${treeId}`, { public_mode: "DECEASED_ONLY" }, baseURL);
  await owner.close();

  const visitor = await browser.newContext({ baseURL, viewport: PHONE });
  const page = await visitor.newPage();
  await page.goto(`/p/${tree.slug}`);
  const small = page.getByRole("region", { name: /^The family of/ });
  await expect(small.getByRole("link", { name: /Harish Sharma/ })).toBeVisible();
  await expect(small.getByRole("link", { name: /Kamala Sharma/ })).toBeVisible();
  await expect(small.getByRole("link", { name: /Ramesh Sharma/ })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Livingson");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await small.getByRole("link", { name: /Ramesh Sharma/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ramesh Sharma" })).toBeVisible();
  await page.getByRole("link", { name: "Start your own tree" }).click();
  await expect(page).toHaveURL(/\/about#plant$/);
  await visitor.close();
});

test("Donate leads to /support, which offers no amount and points to Contact while contributions are off (items A2, 28)", async ({ page }) => {
  await page.goto("/");
  const floating = page.getByTestId("floating-donate");
  await expect(floating).toBeVisible();
  const box = await floating.boundingBox();
  const view = page.viewportSize()!;
  expect(box!.x + box!.width).toBeGreaterThan(view.width - 40);
  expect(box!.y + box!.height).toBeGreaterThan(view.height - 40);
  await page.getByRole("banner").getByRole("link", { name: "Donate" }).click();
  await expect(page).toHaveURL(/\/support$/);
  await expect(page.getByRole("heading", { level: 1, name: "Support Vanshavali" })).toBeVisible();
  await expect(page.getByText(/Online contributions open soon/)).toBeVisible();
  await expect(page.getByText(/₹/)).toHaveCount(0);
  await expect(page.getByTestId("floating-donate")).toHaveCount(0);
  await page.getByRole("link", { name: "Contact us" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "About us and contact" })).toBeVisible();
});

test("register shows the planted names as one line, so the form starts near the top (item 22)", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/");
  await page.getByLabel("Your name").fill("Aarav Sharma");
  await page.getByLabel("Your father's name").fill("Ramesh Sharma");
  await page.getByRole("link", { name: /Save my family tree/ }).click();
  const draft = page.locator("details", { hasText: "ready to save" });
  await expect(draft).toBeVisible();
  expect((await draft.boundingBox())!.height).toBeLessThanOrEqual(80);
  await expect(draft.getByText("Aarav Sharma")).toBeHidden();
  await draft.locator("summary").click();
  await expect(draft.getByText("Aarav Sharma")).toBeVisible();
});

test("on a phone the live tree stays in sight while typing, and a tap on a box goes to its field (items 23 and 24)", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/");
  await expect(page.getByRole("img", { name: /A small family tree/ })).toHaveCount(1);
  const field = page.getByLabel("Your grandfather's name");
  // the last field near the middle of the screen, as it is above an open keyboard
  await field.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 420));
  await field.fill("Suresh Sharma");
  const preview = page.getByRole("list", { name: "Preview of your family tree" });
  await expect(preview.getByText("Suresh Sharma")).toBeInViewport({ ratio: 1 });
  const header = (await page.getByRole("banner").boundingBox())!;
  const box = (await preview.getByText("Suresh Sharma").boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
  expect((await field.boundingBox())!.y).toBeGreaterThan(box.y + box.height);
  await preview.getByText("Mother", { exact: false }).first().click();
  await expect(page.getByLabel("Your mother's name")).toBeFocused();
});

for (const [lang, place] of [["en", "Greater Noida West"], ["hi", "ग्रेटर नोएडा वेस्ट"]] as const) {
  test(`the contacts work and stay whole on a 320 px phone (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addInitScript((l) => localStorage.setItem("vsh_lang", l), lang);
    for (const path of ["/contact", "/privacy", "/nothing-here"]) {
      await page.goto(path);
      const footer = page.locator("footer");
      await expect(footer.locator("address")).toContainText(place);
      await page.evaluate(() => document.fonts.ready);
      for (const href of ["mailto:support@vanshavali.app", "mailto:grievance@vanshavali.app", "https://wa.me/919560304690"]) {
        for (const link of await page.locator(`:is(footer, main li) a[href="${href}"]`).all()) {
          const box = await link.boundingBox();
          // one line, and tall enough for a thumb
          expect(box!.height, `${path} ${href}`).toBeGreaterThanOrEqual(44);
          expect(box!.height, `${path} ${href}`).toBeLessThan(47);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
    }
  });
}
