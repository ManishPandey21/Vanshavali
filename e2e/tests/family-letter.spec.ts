import { execFileSync } from "node:child_process";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createPerson, latestMail, registerWithTree } from "./helpers";

/**
 * ADR-0046 against the real stack, on a phone and on a desktop: one switch for all family dates, the
 * weekly family letter with its sample, stopping the letter from the email without signing in, and a
 * calendar that starts today. The scheduler is run for real, so the email is the one a member gets.
 */
const SHOTS = process.env.VSH_E2E_SHOTS;

async function check(page: Page, name: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${name}: no sideways scrolling`).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).analyze();
  const blocking = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(blocking.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

/** One scheduler pass at a chosen moment, in the backend's own environment. */
function tick(at: Date) {
  const db = process.env.VSH_E2E_DB ?? "vsh_e2e";
  const role = process.env.VSH_E2E_APP_ROLE ?? "vsh_app_e2e";
  const admin = process.env.VSH_E2E_ADMIN_URL ?? "postgresql+psycopg://vanshavali:vanshavali@localhost:5432/postgres";
  const code = `import datetime as dt; from app.modules.notifications.service import tick; tick(now=dt.datetime.fromisoformat("${at.toISOString()}"))`;
  execFileSync("uv", ["run", "python", "-c", code], {
    cwd: "../backend",
    env: {
      ...process.env,
      VSH_ENV: "test",
      VSH_JOB_MODE: "sync",
      VSH_DATABASE_URL: admin.replace(/\/[^/]*$/, `/${db}`).replace(/\/\/[^@/]*@/, `//${role}:${role}@`),
      VSH_PUBLIC_BASE_URL: `http://localhost:${process.env.VSH_E2E_WEB_PORT ?? 3100}`,
      VSH_MAIL_BACKEND: "file",
      VSH_MAIL_FILE_DIR: `${process.cwd()}/.e2e-mail`,
    },
  });
}

for (const [label, viewport] of [
  ["390", { width: 390, height: 844 }],
  ["1280", { width: 1280, height: 900 }],
] as const) {
  test.describe(`at ${label}px`, () => {
    test.use({ viewport, timezoneId: "Asia/Kolkata" });

    test("switch on all family dates, ask for the letter, and stop it from the email", async ({ page, browser, baseURL }) => {
      const ctx = page.context();
      const { treeId, userEmail: email } = await registerWithTree(ctx, baseURL!, "Mishra parivar", "Meera Mishra");
      // the page runs in India, whatever the clock of the machine running this
      const on = (days: number) => new Date(Date.now() + days * 86_400_000 + 5.5 * 3_600_000);
      const born = (d: Date, year: number) => ({ date: { precision: "exact", year, month: d.getUTCMonth() + 1, day: d.getUTCDate() } });
      await createPerson(ctx, baseURL!, treeId, "Asha", "Mishra", { profile_status: "living", birth: born(on(1), 1986) });
      await createPerson(ctx, baseURL!, treeId, "Kamla", "Mishra", { death: born(on(9), 2001) });

      // the calendar starts today and speaks plainly
      await page.goto(`/t/${treeId}/calendar`);
      await expect(page.getByText("Tomorrow", { exact: true })).toBeVisible();
      await expect(page.getByText("In 9 days")).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/tithi|calendar engine/i);
      await check(page, `calendar-${label}`);
      await page.getByRole("button", { name: "Earlier" }).click();
      await page.getByRole("button", { name: "Back to today" }).click();

      // one switch covers everyone
      await page.goto(`/t/${treeId}/reminders`);
      const all = page.getByRole("switch", { name: "Remind me of all family birthdays and barsi" });
      await expect(all).toHaveAttribute("aria-checked", "false");
      await expect(page.locator("main")).not.toContainText(/SMS|WhatsApp|not available/);
      await check(page, `reminders-off-${label}`);
      await all.click();
      await expect(page.getByText(/It covers 2 dates today/)).toBeVisible();
      await expect(page.getByRole("region", { name: "Coming up" }).getByText("You will be reminded")).toHaveCount(2);

      // a sample first, then the letter itself
      await page.getByRole("button", { name: "See a sample" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByText(/Asha Mishra's birthday/)).toBeVisible();
      await expect(dialog.getByText(/Remembering Kamla Mishra/)).toBeVisible();
      await check(page, `sample-${label}`);
      await dialog.getByRole("button", { name: "Close" }).last().click();
      const letter = page.getByRole("switch", { name: "Weekly family letter" });
      await letter.click();
      await expect(letter).toHaveAttribute("aria-checked", "true");
      const tomorrow = on(1).toLocaleDateString("en", { weekday: "long", timeZone: "Asia/Kolkata" });
      await page.getByLabel("Which day?").selectOption({ label: tomorrow });
      await expect(page.getByText(new RegExp(`Next letter: ${tomorrow}`))).toBeVisible();
      await check(page, `reminders-on-${label}`);

      // the scheduler, after 8 in the morning tomorrow in India
      const at = new Date(`${on(1).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}T08:05:00+05:30`);
      tick(at);
      const birthday = await latestMail(email, "reminder");
      expect(birthday.subject).toContain("Asha Mishra's birthday");
      const mail = await latestMail(email, "digest");
      expect(mail.subject).toBe("This week in Mishra parivar");
      expect(mail.text).toContain("Kamla Mishra");

      // the link in the email works for someone who is not signed in, and only stops the letter
      const stop = /\/unsubscribe#\S+/.exec(mail.text)![0];
      const anon = await browser.newContext({ viewport, baseURL });
      const other = await anon.newPage();
      await other.goto(stop);
      await expect(other.getByText(/You will not get this weekly letter any more/)).toBeVisible();
      await check(other, `unsubscribe-${label}`);
      await anon.close();
      await page.reload();
      await expect(letter).toHaveAttribute("aria-checked", "false");
      await expect(all).toHaveAttribute("aria-checked", "true");

      // the same page in Hindi
      await page.getByRole("button", { name: "हिन्दी", exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", "hi");
      await page.goto(`/t/${treeId}/reminders`);
      await expect(page.getByRole("switch", { name: "परिवार की साप्ताहिक चिट्ठी" })).toBeVisible();
      await check(page, `reminders-hi-${label}`);
    });
  });
}
