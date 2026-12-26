import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, confirmNotice, freshTotpWindow, latestPhoneCode, openVerificationLink, totp, uniqueEmail } from "./helpers";

/** Sign in and register with a mobile number and a one-time code (ADR-0043). */

let n = Math.floor(Math.random() * 1_000_000);
const newNumber = () => `98${String((n += 1)).padStart(8, "0")}`;
const SHOTS = process.env.VSH_E2E_SHOTS;

/** No sideways scroll and, when VSH_E2E_SHOTS names a folder, a screenshot to look at. */
async function look(page: Page, name: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}-${page.viewportSize()?.width}.png`, fullPage: true });
}

async function askForCode(page: Page, number: string) {
  await page.getByRole("button", { name: "Use my mobile number" }).click();
  await page.getByRole("textbox", { name: "Mobile number" }).fill(number);
  await page.getByRole("button", { name: "Send me the code" }).click();
  await expect(page.getByLabel("6-digit code")).toBeFocused();
}

async function enterCode(page: Page, number: string) {
  await page.getByLabel("6-digit code").fill(await latestPhoneCode(`+91${number}`));
  await page.getByRole("button", { name: "Continue" }).click();
}

const resendPause = () => new Promise((r) => setTimeout(r, 2200));

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
]) {
  test(`an elder registers and signs in with only a phone (${viewport.width}px)`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const number = newNumber();
    await page.goto("/register");
    await expect(page.getByRole("button", { name: "Use my mobile number" })).toBeVisible();
    await look(page, "1-register");
    await page.getByRole("button", { name: "Use my mobile number" }).click();
    const form = page.getByRole("region", { name: /with your mobile number/ });
    await form.getByLabel("Your name").fill("Kamla Devi");
    await form.getByRole("textbox", { name: "Mobile number" }).fill("12345");
    await form.getByRole("button", { name: "Send me the code" }).click();
    // found in the browser, said at the field, and the cursor goes back to it (UX audit items 8 and 57)
    await expect(form.getByRole("textbox", { name: "Mobile number" })).toHaveAccessibleDescription(/An Indian mobile number has 10 digits/);
    await expect(form.getByRole("textbox", { name: "Mobile number" })).toBeFocused();
    await look(page, "2-register-number");
    await form.getByRole("textbox", { name: "Mobile number" }).fill(`+91 ${number}`);
    await form.getByRole("button", { name: "Send me the code" }).click();
    await expect(form.getByText(/We sent a code to \+91 98/)).toBeVisible();
    const code = await latestPhoneCode(`+91${number}`);
    await form.getByLabel("6-digit code").fill(code === "000000" ? "111111" : "000000");
    await form.getByRole("button", { name: "Continue" }).click();
    await expect(form.getByRole("alert")).toContainText("That code is not right");
    await look(page, "3-register-code");
    await enterCode(page, number);
    await confirmNotice(page);
    // new accounts continue to the guided first run
    await expect(page.getByRole("heading", { name: "Start your family tree" })).toBeVisible();

    // the account page works without an email or a password
    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "Mobile number for signing in" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Change password" })).toHaveCount(0);
    await look(page, "4-account-phone-only");
    await page.getByRole("button", { name: /^Account: / }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

    // signing in again goes to the same account, without asking a name
    await resendPause();
    await askForCode(page, number);
    await look(page, "5-login-code");
    await enterCode(page, number);
    await expect(page.getByRole("heading", { name: "Your family trees" })).toBeVisible();
  });
}

test("signing in with a new number asks the name and makes the account, in Hindi", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  const number = newNumber();
  await page.addInitScript(() => localStorage.setItem("vsh_lang", "hi"));
  await page.goto("/login");
  await page.getByRole("button", { name: "मोबाइल नंबर से आगे बढ़ें" }).click();
  await page.getByRole("textbox", { name: "मोबाइल नंबर" }).fill(number);
  await page.getByRole("button", { name: "मुझे कोड भेजें" }).click();
  await page.getByLabel("6 अंकों का कोड").fill(await latestPhoneCode(`+91${number}`));
  await look(page, "6-hindi-code");
  await page.getByRole("button", { name: "आगे बढ़ें", exact: true }).click();
  await expect(page.getByText("यह नंबर यहाँ नया है। आपका नाम क्या है?")).toBeVisible();
  await page.getByLabel("आपका नाम").fill("कमला देवी");
  await look(page, "7-hindi-name");
  await page.getByRole("button", { name: "मेरा खाता बनाएँ" }).click();
  await expect(page).not.toHaveURL(/login/);
});

test("an email account adds a phone, and two-step verification still applies", async ({ page }) => {
  const email = uniqueEmail("phone");
  const number = newNumber();
  await page.goto("/register");
  await page.getByLabel("Your name").fill("Ramesh Gupta");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await openVerificationLink(page, email);
  await expect(page.getByRole("heading", { name: "Start your family tree" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account");
  const section = page.getByRole("region", { name: "Mobile number for signing in" });
  await section.getByRole("button", { name: "Add my mobile number" }).click();
  await section.getByRole("textbox", { name: "Mobile number" }).fill(number);
  await section.getByLabel("Current password").fill("not the password");
  await section.getByRole("button", { name: "Send me the code" }).click();
  await expect(section.getByRole("alert")).toContainText("That password is not right");
  await look(page, "8-account-add");
  await section.getByLabel("Current password").fill(PASSWORD);
  await section.getByRole("button", { name: "Send me the code" }).click();
  await section.getByLabel("6-digit code").fill(await latestPhoneCode(`+91${number}`));
  await section.getByRole("button", { name: "Save this number" }).click();
  await expect(section.getByText("Your mobile number is saved.")).toBeVisible();
  await look(page, "9-account-linked");

  await page.getByRole("button", { name: "Set up two-step verification" }).click();
  const secret = (await page.getByTestId("mfa-secret").innerText()).trim();
  await freshTotpWindow();
  await page.getByLabel("Authentication code").fill(await totp(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("heading", { name: /Two-step verification/ }).getByText("On")).toBeVisible();

  await page.context().clearCookies();
  await page.goto("/login");
  await resendPause();
  await askForCode(page, number);
  await enterCode(page, number);
  await page.getByLabel("Code from your authenticator app").fill("000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toContainText("authenticator app is not right");
  await look(page, "10-mfa");
  await freshTotpWindow();
  await page.getByLabel("Code from your authenticator app").fill(await totp(secret));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Your family trees" })).toBeVisible();
});

test("a phone-only account closes with a code to its own number", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const number = newNumber();
  await page.goto("/login");
  await askForCode(page, number);
  await enterCode(page, number);
  await page.getByLabel("Your name").fill("Closing Soon");
  await page.getByRole("button", { name: "Create my account" }).click();
  await confirmNotice(page);
  await expect(page.getByRole("heading", { name: "Your family trees" })).toBeVisible();
  await resendPause();
  await page.goto("/account");
  const section = page.getByRole("region", { name: "Close account" });
  await section.getByRole("button", { name: "Send me a code" }).click();
  await expect(section.getByLabel("Code sent to your current number")).toBeVisible(); // the message is written by then
  await section.getByLabel("Code sent to your current number").fill(await latestPhoneCode(`+91${number}`));
  await section.getByLabel(/CLOSE/).fill("CLOSE");
  await look(page, "11-close");
  await section.getByRole("button", { name: /Close/ }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});
