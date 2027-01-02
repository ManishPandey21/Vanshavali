import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { PASSWORD, freshTotpWindow, registerWithTree, createPerson, totp } from "./helpers";
import AxeBuilder from "@axe-core/playwright";

const ADMIN_URL = process.env.VSH_E2E_ADMIN_URL ?? "postgresql+psycopg://vanshavali:vanshavali@localhost:5432/postgres";
/** An operator's command, run as the owner of the database like on the server. */
const operator = (...args: string[]) =>
  execFileSync("uv", ["run", "python", "-m", ...args], {
    cwd: "../backend",
    env: { ...process.env, VSH_DATABASE_URL: ADMIN_URL.replace(/\/[^/]*$/, `/${process.env.VSH_E2E_DB ?? "vsh_e2e"}`) },
  });

/** ADR-0057: a named person, given the permission by the operator, looks at the tables and changes nothing. */
test("a system administrator sees structure and counts, masked accounts, and no family's rows", async ({ page, baseURL }) => {
  test.setTimeout(150_000);
  const { treeId, userEmail: email } = await registerWithTree(page.context(), baseURL!, "Sharma parivar", "Asha Sharma");
  await createPerson(page.context(), baseURL!, treeId, "Ramdhari", "Sharma", { profile_status: "deceased", sex_at_birth: "male" });

  // an ordinary person finds nothing there
  await page.goto("/admin/data");
  await expect(page.getByText("View only")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Go to my trees" }).or(page.getByRole("heading", { level: 1 })).first()).toBeVisible();

  await page.goto("/account");
  await page.getByRole("button", { name: "Set up two-step verification" }).click();
  const secret = (await page.getByTestId("mfa-secret").innerText()).trim();
  await freshTotpWindow();
  await page.getByLabel("Authentication code").fill(await totp(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("heading", { name: /Two-step verification/ }).getByText("On")).toBeVisible();
  operator("app.cli.platform", "grant", email, "--capability", "system.read", "--name", "Asha Sharma", "--reason", "test", "--operator", "Ravi");
  operator("app.cli.maintenance", "count-tables");

  // the session from before two-step sign-in does not count: confirm, and come back to the same page
  await page.goto("/admin/data/person?tab=rows");
  await expect(page.getByRole("heading", { name: "Confirm it is you" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in again" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Two-step verification" })).toBeVisible();
  // one code works once: the next one is needed if this one was used to turn it on
  await page.waitForTimeout(30_500 - (Date.now() % 30_000));
  await page.getByLabel("Authentication code").fill(await totp(secret));
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/data\/person\?tab=rows$/);
  await expect(page.getByRole("heading", { name: "These rows belong to families" })).toBeVisible();
  await expect(page.getByText("Ramdhari")).toHaveCount(0);

  await page.getByRole("link", { name: "All data tables" }).click();
  await expect(page.getByRole("link", { name: "app_user", exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("searchbox", { name: "Search for a table or column" }).fill("sign in");
  await page.getByRole("link", { name: "app_user", exact: true }).click();
  await page.getByRole("tab", { name: "Rows" }).click();
  const users = page.getByRole("table", { name: "People who can sign in" });
  await expect(users.getByText(/^a•••@|^.•••@/).first()).toBeVisible();
  await expect(page.getByText(email)).toHaveCount(0);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);

  // one account, by its full address only; the explanation can be copied
  await page.getByRole("link", { name: "Accounts", exact: true }).click();
  await page.getByLabel("Full email address").fill("nobody@example.com");
  await page.getByRole("button", { name: "Find account" }).click();
  await expect(page.getByRole("heading", { name: "No account uses that address" })).toBeVisible();
  await page.getByLabel("Full email address").fill(email);
  await page.getByRole("button", { name: "Find account" }).click();
  await expect(page.getByRole("heading", { name: email })).toBeFocused();
  await expect(page.getByText(/^Two-step sign-in is on\./)).toBeVisible();
  await expect(page.getByText("1 (names are not shown)")).toBeVisible();
  await expect(page.getByText("Sharma parivar")).toHaveCount(0);
  expect(page.url()).not.toContain("@");
  const wcag = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
  expect((await new AxeBuilder({ page }).withTags(wcag).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.setViewportSize({ width: 360, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 860 });

  // and all of it is on record, without the address
  await page.getByRole("main").getByRole("link", { name: "Activity" }).click();
  const done = page.getByRole("table", { name: "Activity" });
  await expect(done.getByText("Opened one account").first()).toBeVisible();
  await expect(done.getByText("Looked at rows of app_user").first()).toBeVisible();
  await expect(done.getByText("Gave Asha Sharma the permission system.read").first()).toBeVisible();
  await expect(page.getByText(email)).toHaveCount(0);
  expect((await new AxeBuilder({ page }).withTags(wcag).analyze()).violations.map((v) => v.id)).toEqual([]);

  // a reference table can be searched; on a phone nothing scrolls sideways
  await page.goto("/admin/data/geo_unit?tab=rows");
  await expect(page.getByRole("searchbox", { name: "Search these rows" })).toBeVisible();
  for (const url of ["/admin/data", "/admin/data/app_user", "/admin/data/app_user?tab=rows", "/admin/data/geo_unit?tab=rows", "/admin/activity"]) {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(url);
    await expect(page.getByRole("table").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
  await page.getByRole("button", { name: /Activity$/ }).click();
  await expect(page.getByRole("link", { name: "Back to my families" })).toBeVisible();
});
