import i18n, { serverWords } from "../i18n";

/**
 * What the reader is told when the server refuses something (audit items 8 and 56), in their language.
 * English shows the server's own sentence when it is one; Hindi always uses src/i18n/serverErrors.hi.ts.
 * Nobody is shown a status code, a field path or the wording of the validation library.
 */
export interface Refusal {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

export interface WrongField {
  loc: (string | number)[];
  msg: string;
  type?: string;
}

const TECHNICAL = /[a-z]_[a-z]|[{}<>=≤≥\n]|\b(null|JSON|IANA|CSRF|cursor|param(eter)?s?|uuid)\b|^Request failed|^(Not Found|Internal Server Error|Bad Gateway)$/i;
/** Written by the validation library, not by us. */
const LIBRARY = /^(Input should|String should|Value should|Field required|List should|Extra inputs|value is not a valid|Unable to|JSON decode)/i;

const number = (text: string) => /\d+(?:\.\d+)?/.exec(text.replace(/(\d),(?=\d{2,3})/g, "$1"))?.[0];
const fill = (text: string, n: string | undefined) => text.replace("{{n}}", n ?? "");
const isHindi = () => i18n.language?.startsWith("hi");

/** The server's own sentence, if a person can read it. */
function readable(message: string | null | undefined): string | null {
  const m = message?.trim();
  if (!m || TECHNICAL.test(m) || LIBRARY.test(m)) return null;
  return m[0]!.toLocaleUpperCase("en") + m.slice(1);
}

function mistake(type: string, msg: string): string {
  if (type === "missing" || /^(string_type|none_required)$/.test(type)) return "missing";
  if (/not a valid email/i.test(msg)) return "email";
  if (/phone number/i.test(msg)) return "phone";
  if (type.startsWith("url")) return "url";
  if (type.startsWith("date")) return "date";
  if (type.startsWith("time")) return "time";
  if (/^(int|float|decimal|finite)_/.test(type)) return "number";
  if (/^(enum|literal_error|bool_|uuid)/.test(type)) return "choice";
  if (type === "string_too_short") return number(msg) === "1" ? "missing" : "tooShort";
  if (type === "string_too_long") return "tooLong";
  if (type === "too_short") return "empty";
  if (type === "too_long") return "tooMany";
  if (/^greater_than/.test(type)) return "tooSmall";
  if (/^less_than/.test(type)) return "tooLarge";
  return "wrong";
}

/** What is wrong with one field, without its name: for the line under the field. */
export function fieldText(d: WrongField): string {
  const msg = String(d.msg ?? "").replace(/^Value error, /, "");
  const words = serverWords(i18n.language);
  const own = words?.messages[msg];
  if (own) return own;
  const kind = mistake(d.type ?? "", msg);
  if (!words) return i18n.t("errors.validation");
  if (kind !== "wrong") return fill(words.types[kind as keyof typeof words.types], number(msg));
  return (!isHindi() && readable(msg)) || words.types.wrong;
}

function wrongFields(details: unknown): string | null {
  if (!Array.isArray(details)) return null;
  const names = serverWords(i18n.language)?.fields ?? {};
  const said: string[] = [];
  for (const d of details as WrongField[]) {
    if (!d || !Array.isArray(d.loc)) continue;
    const field = d.loc.slice(1).reverse().find((p): p is string => typeof p === "string" && p in names);
    const line = field ? `${names[field]}: ${fieldText(d)}` : fieldText(d);
    if (!said.includes(line)) said.push(line);
  }
  return said.length ? said.slice(0, 3).join(" ") : null;
}

export function errorText(e: Refusal): string {
  const words = serverWords(i18n.language);
  if (e.status === 0) return i18n.t("errors.network");
  if (e.code === "review_required") return i18n.t("review.requiredNotice");
  if (e.code === "validation_error") {
    const which = wrongFields(e.details);
    if (which) return which;
  }
  const n = number(e.message ?? "");
  const known = words?.messages[e.message] ?? ((n && words?.codes[`${e.code}_n`]) || words?.codes[e.code]);
  const general = /^(forbidden|not_found|conflict|unprocessable|bad_request|http_error|rate_limited|unauthenticated)$/.test(e.code);
  const own = isHindi() ? null : readable(e.message);
  // An unexpected failure on our side says so; the few expected ones (busy, storage) have their own words.
  if (e.status >= 500 && (general || !(known || own))) return i18n.t("errors.server");
  if (e.code === "not_found" || (e.status === 404 && general)) return i18n.t("errors.notFound");
  if (e.code === "forbidden" && (/^You do not have permission to perform/.test(e.message) || (!own && !words?.messages[e.message]))) return i18n.t("errors.forbidden");
  if (e.status === 429 && general) return i18n.t("errors.rateLimited");
  // A sentence written for this very case is better than the general one for its code.
  if (general && own) return own;
  if (known) return fill(known, n);
  return own ?? i18n.t(e.status >= 500 ? "errors.server" : "errors.generic");
}

/** A line of a report (imported files): in Hindi by its code, otherwise as the server wrote it. */
export function noteText(note: { code: string; message: string }): string {
  return (isHindi() && serverWords("hi")?.codes[note.code]) || note.message;
}
