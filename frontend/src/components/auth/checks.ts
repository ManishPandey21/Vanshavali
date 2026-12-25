/**
 * What is wrong with a sign-in field, found in the browser so that the message stands at the field and
 * in the reader's language (UX audit item 8). Each result is a key under `join.err`; the server
 * still checks everything again.
 */

export type EmailProblem = "emailMissing" | "emailInvalid";
export function emailProblem(v: string): EmailProblem | null {
  const s = v.trim();
  if (!s) return "emailMissing";
  // deliberately loose: something, an @, a name with a dot. Real addresses are never refused here.
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(s) ? null : "emailInvalid";
}

export type PhoneProblem = "phoneMissing" | "phoneAbroad" | "phoneInvalid";
/** The same forms the server accepts: spaces, dashes, a leading 0, 91 or +91, Hindi digits. */
export function phoneProblem(v: string): PhoneProblem | null {
  const s = v.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966)).replace(/[\s\-().\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "");
  if (!s) return "phoneMissing";
  const abroad = /^(?:\+|00)(\d+)$/.exec(s);
  if (abroad && !abroad[1]!.startsWith("91")) return "phoneAbroad";
  const local = abroad ? abroad[1]!.slice(2) : s.length === 12 && s.startsWith("91") ? s.slice(2) : s.length === 11 ? s.replace(/^0/, "") : s;
  if (/^[6-9]\d{9}$/.test(local)) return null;
  // ten digits that no Indian mobile starts with: very likely a number from another country
  return /^[1-5]\d{9}$/.test(local) ? "phoneAbroad" : "phoneInvalid";
}

/**
 * After the server refused a form: put the reader back on the field to correct, or on the message
 * when no field is to blame (UX audit item 57). The button they pressed was disabled meanwhile, so the
 * browser has forgotten where they were.
 */
export function focusAfterFailure(form: HTMLElement | null | undefined, field?: string) {
  requestAnimationFrame(() => {
    const target = (field && form?.querySelector<HTMLInputElement>(field)) || form?.querySelector<HTMLElement>("[data-form-error]");
    target?.focus();
    if (target instanceof HTMLInputElement) target.select();
  });
}
