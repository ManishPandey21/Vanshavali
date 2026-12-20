/**
 * Email and phone checks for contact fields (ADR-0031, ADR-0041). They mirror the server's rules
 * (`profile_details.schemas.validate_contact`); the server stays the authority.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164 = /^\+[1-9][0-9]{7,14}$/;

export function isValidEmail(value: string): boolean {
  return EMAIL.test(value.trim());
}

/**
 * The international (E.164) form of a phone number as people type it in India, or null when it
 * cannot be read as one. "98765 43210", "098765-43210" and "91 98765 43210" become +919876543210;
 * a number that already starts with + or 00 keeps its own country code. Nothing else is guessed.
 */
export function normalizePhone(input: string): string | null {
  let v = input.trim().replace(/[\s\-().\u00a0]/g, "");
  if (!v) return null;
  if (v.startsWith("00")) v = `+${v.slice(2)}`;
  if (!v.startsWith("+")) {
    if (/^[6-9]\d{9}$/.test(v)) v = `+91${v}`; // a 10-digit Indian mobile number
    else if (/^0[6-9]\d{9}$/.test(v)) v = `+91${v.slice(1)}`; // with the trunk 0
    else if (/^91[6-9]\d{9}$/.test(v)) v = `+${v}`; // with the country code but no +
    else return null;
  }
  return E164.test(v) ? v : null;
}

/** "+919876543210" → "+91 98765 43210" for display; other numbers are shown as stored. */
export function formatPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}
