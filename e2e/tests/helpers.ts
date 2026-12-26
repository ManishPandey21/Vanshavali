import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Browser, BrowserContext, Page } from "@playwright/test";

export const PASSWORD = "a-long-e2e-passphrase-42";

let counter = 0;
export function uniqueEmail(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}@example.com`;
}

/**
 * Calls the real API with the page context's cookies (session + CSRF double-submit), exactly as
 * the SPA does. Throws with the server's error body on failure unless `allowError` is set.
 */
export async function api<T = unknown>(
  ctx: BrowserContext,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  data?: unknown,
  baseURL = "",
): Promise<T> {
  const csrf = (await ctx.cookies()).find((c) => c.name === "vsh_csrf")?.value ?? "";
  const res = await ctx.request.fetch(`${baseURL}/api/v1${path}`, {
    method,
    data,
    headers: method === "GET" ? {} : { "X-CSRF-Token": csrf },
  });
  if (!res.ok()) throw new Error(`${method} ${path} → ${res.status()} ${await res.text()}`);
  return (await res.json()) as T;
}

/** Where the backend's file mail backend writes (see playwright.config.ts). */
export const MAIL_DIR = process.env.VSH_E2E_MAIL_DIR ?? path.resolve(process.cwd(), ".e2e-mail");

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
  kind: string;
}

/** Newest email to `to` (optionally of one kind), polling briefly in case delivery lags the response. */
export async function latestMail(to: string, kind?: string, timeoutMs = 10_000): Promise<Mail> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let files: string[] = [];
    try {
      files = (await readdir(MAIL_DIR)).filter((f) => f.endsWith(".json")).sort().reverse();
    } catch {
      /* directory not created yet */
    }
    for (const f of files) {
      const m = JSON.parse(await readFile(path.join(MAIL_DIR, f), "utf-8")) as Mail;
      if (m.to.toLowerCase() === to.toLowerCase() && (!kind || m.kind === kind)) return m;
    }
    if (Date.now() > deadline) throw new Error(`no ${kind ?? ""} email for ${to} in ${MAIL_DIR}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** The same-site path (with query) of the first verification/reset link in an email. */
export function linkPath(mail: Mail, kind: "verify-email" | "reset-password"): string {
  const m = mail.text.match(new RegExp(`/${kind}/[A-Za-z0-9_-]+(?:[?#]\\S*)?`));
  if (!m) throw new Error(`no ${kind} link in email "${mail.subject}"`);
  return m[0];
}

/** Reads the personal-data notice (ADR-0054) and confirms it in the page, in whichever language it is shown. */
export async function confirmNotice(page: Page): Promise<void> {
  const form = page.locator("main form").filter({ has: page.locator("fieldset") });
  await form.locator("input[type=checkbox]").first().check();
  await form.locator("button[type=submit]").click();
  await form.waitFor({ state: "detached" });
}

/**
 * Opens the newest verification link sent to `email` in `page` (which signs that page in) and confirms
 * the personal-data notice that follows, unless the link leads somewhere that does not ask (`notice: false`).
 */
export async function openVerificationLink(page: Page, email: string, { notice = true } = {}): Promise<void> {
  const mail = await latestMail(email, "verify_email");
  await page.goto(linkPath(mail, "verify-email"));
  if (notice) await confirmNotice(page);
}

/** The same through the API, with every optional permission unless `purposes` says otherwise. */
export async function giveConsent(ctx: BrowserContext, baseURL: string, purposes?: string[]): Promise<void> {
  const n = await api<{ version: string; language: string; options: { purpose: string }[] }>(ctx, "GET", "/consent-notice?lang=en", undefined, baseURL);
  await api(ctx, "POST", "/me/consents", { version: n.version, language: n.language, accept: true, purposes: purposes ?? n.options.map((o) => o.purpose) }, baseURL);
}

export interface Seeded {
  treeId: string;
  userEmail: string;
}

/**
 * Registers a fresh user through the real email-verification flow: register (202, nobody signed in),
 * read the newest verification email for the address, and redeem its token, which signs this
 * context in.
 */
export async function registerVerified(ctx: BrowserContext, baseURL: string, email: string, displayName = "E2E Owner"): Promise<void> {
  await api(ctx, "POST", "/auth/register", { email, password: PASSWORD, display_name: displayName, preferred_language: "en" }, baseURL);
  const token = linkPath(await latestMail(email, "verify_email"), "verify-email").split("/")[2].split(/[?#]/)[0];
  await api(ctx, "POST", "/auth/verify-email", { token }, baseURL);
  await giveConsent(ctx, baseURL);
}


/** Confirms the family-data statement for a tree (ADR-0011) so people can be added to it. */
export async function attest(ctx: BrowserContext, baseURL: string, treeId: string): Promise<void> {
  const stmt = await api<{ version: string; language: string }>(ctx, "GET", "/consent-statements/family_data?lang=en", undefined, baseURL);
  await api(ctx, "POST", `/trees/${treeId}/attestation`, { statement_version: stmt.version, language: stmt.language }, baseURL);
}

/** Registers a fresh, verified user (signed in on this context), creates a tree and confirms the family-data statement for it. */
export async function registerWithTree(ctx: BrowserContext, baseURL: string, treeName: string, displayName = "E2E Owner"): Promise<Seeded> {
  const userEmail = uniqueEmail("owner");
  await registerVerified(ctx, baseURL, userEmail, displayName);
  const tree = await api<{ id: string }>(ctx, "POST", "/trees", { name: treeName }, baseURL);
  await attest(ctx, baseURL, tree.id);
  return { treeId: tree.id, userEmail };
}

export async function createPerson(
  ctx: BrowserContext,
  baseURL: string,
  treeId: string,
  given: string,
  surname: string,
  extra: Record<string, unknown> = {},
): Promise<{ id: string; display_name: string }> {
  return api(ctx, "POST", `/trees/${treeId}/people`, { names: [{ given_name: given, surname, is_preferred: true }], ...extra }, baseURL);
}

/**
 * Renders printed text to a PNG in the browser (no image libraries needed). Plain black-on-white
 * sans-serif text at a size Tesseract reads reliably.
 */
export async function renderTextPng(browser: Browser, lines: string[], title?: string): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 1400, height: 120 + lines.length * 70 }, deviceScaleFactor: 1 });
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  await page.setContent(
    `<html><body style="margin:0;background:#fff;color:#000;font-family:'DejaVu Sans','Liberation Sans',Arial,sans-serif;font-size:34px;line-height:70px;padding:30px 40px">` +
      (title ? `<div style="font-weight:bold">${esc(title)}</div>` : "") +
      lines.map((l) => `<div>${esc(l)}</div>`).join("") +
      `</body></html>`,
  );
  const png = await page.screenshot({ fullPage: true, type: "png" });
  await page.close();
  return png;
}

/** Tiny valid PDF (text only) for documents where OCR is irrelevant. */
export function simplePdf(text: string): Buffer {
  const content = `BT /F1 18 Tf 72 720 Td (${text.replace(/[()\\]/g, "")}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** Picks a person in a PersonPicker combobox labelled `label` inside `scope`. */
export async function pickPerson(page: Page, label: string, name: string, scope?: ReturnType<Page["locator"]>) {
  const root = scope ?? page.locator("body");
  await root.getByRole("combobox", { name: label }).fill(name.split(" ")[0]);
  await page.getByRole("option", { name: new RegExp(name) }).first().click();
}

/** RFC 4648 base32 decode (TOTP secrets). */
function base32Decode(s: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = s.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) throw new Error(`invalid base32 character ${ch}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 6238 TOTP (HMAC-SHA-1, 30 s step, 6 digits) computed with node:crypto. */
export async function totp(secret: string, at = Date.now()): Promise<string> {
  const { createHmac } = await import("node:crypto");
  const counter = Math.floor(at / 1000 / 30);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const off = h[h.length - 1] & 0x0f;
  const code = ((h.readUInt32BE(off) & 0x7fffffff) % 1_000_000).toString();
  return code.padStart(6, "0");
}

/** Waits until the current 30-s window has at least `margin` ms left (avoids boundary flakes). */
export async function freshTotpWindow(margin = 5000) {
  const left = 30_000 - (Date.now() % 30_000);
  if (left < margin) await new Promise((r) => setTimeout(r, left + 100));
}

/** CRC-32 (IEEE), for the minimal zip writer below. */
function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

/** A minimal, uncompressed (STORE) zip, enough to build GEDCOM photo packages in tests. */
export function storedZip(files: Record<string, Buffer | string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf-8");
    const fname = Buffer.from(name, "utf-8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fname.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(fname.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, fname, data);
    centrals.push(central, fname);
    offset += local.length + fname.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

/** Newest one-time code sent by text message to `e164`. */
export async function latestPhoneCode(e164: string, timeoutMs = 10_000): Promise<string> {
  const dir = path.resolve(process.cwd(), ".e2e-sms", "sms");
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).sort().reverse();
    for (const f of files) {
      const m = JSON.parse(await readFile(path.join(dir, f), "utf-8")) as { to: string; text: string };
      const code = m.to === e164 ? m.text.match(/\d{6}/)?.[0] : undefined;
      if (code) return code;
    }
    if (Date.now() > deadline) throw new Error(`no code for ${e164} in ${dir}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** Open one of the profile's less-used sections: More, then its name. */
export async function openSection(page: Page, name: string) {
  await page.getByRole("tab", { name: "More", exact: true }).click();
  await page.getByRole("tabpanel").getByRole("button", { name: new RegExp(`^${name}`) }).click();
}

/** Choose how the tree is drawn: from the row of buttons, or on a phone from the "View" sheet. */
export async function treeView(page: Page, choice: string) {
  const button = page.getByRole("button", { name: choice, exact: true });
  const sheet = page.getByRole("button", { name: /^View: / });
  await button.or(sheet).first().waitFor();
  if (await sheet.isVisible()) await sheet.click();
  await button.click();
}

/** The profile's "…" with everything beyond "Edit" and "View in tree". */
export const openActions = (page: Page) => page.getByRole("button", { name: "Profile actions", exact: true }).click();

/** The Family tab's one button: "Add a relative", then who ("Parent", "Child", "Another relative" …). */
export async function addRelative(page: Page, who: string) {
  await page.getByRole("button", { name: "Add a relative", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${who}`) }).click();
}
