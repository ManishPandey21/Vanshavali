import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import i18n from "./index";
import en from "./serverErrors.en";
import hi from "./serverErrors.hi";
import { errorText, fieldText } from "../lib/errorText";

const root = path.resolve(__dirname, "../../../backend/app");
const py = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? py(path.join(dir, f.name)) : f.name.endsWith(".py") ? [path.join(dir, f.name)] : []));
const source = py(root).map((f) => readFileSync(f, "utf8"));
const all = source.join("\n");

/** Codes that name something else: why two people may be the same person, never an error. */
const NOT_ERRORS = new Set(["birth_year", "birth_years", "same_name", "similar_name", "same_parent", "same_spouse", "same_village"]);
const codes = new Set(
  [...all.matchAll(/\bcode\s*=\s*"([a-z0-9_]+)"/g), ...all.matchAll(/_body\(\s*"([a-z0-9_]+)"/g), ...all.matchAll(/"code":\s*"([a-z0-9_]+)"/g)].map((m) => m[1]!).filter((c) => !NOT_ERRORS.has(c)),
);

const refuse = (code: string, message: string, status = 422, details?: unknown) => errorText({ status, code, message, details });

describe("what the server refuses, in Hindi", () => {
  it("has wording for every error code in the backend", () => {
    expect(codes.size).toBeGreaterThan(180);
    expect([...codes].filter((c) => !hi.codes[c])).toEqual([]);
  });

  it("keeps no wording for sentences the backend no longer says", () => {
    const said = all.replace(/"\s*\n\s*f?"/g, "");
    expect(Object.keys({ ...hi.messages, ...en.messages }).filter((m) => !m.includes(";") && !said.includes(m))).toEqual([]);
  });

  it("is written in Devanagari, with the same field names as English", () => {
    const plain = [...Object.values(hi.codes), ...Object.values(hi.messages), ...Object.values(hi.types), ...Object.values(hi.fields)];
    expect(plain.filter((v) => !/[ऀ-ॿ]/.test(v))).toEqual([]);
    expect(Object.keys(hi.fields)).toEqual(Object.keys(en.fields));
  });
});

describe("errorText", () => {
  afterEach(() => i18n.changeLanguage("en").then(() => undefined));
  const email = [{ loc: ["body", "email"], msg: "value is not a valid email address: An email address must have an @-sign.", type: "value_error" }];

  it("never shows the validation library's words or a field path", async () => {
    expect(refuse("validation_error", "Invalid request", 422, email)).toBe("Email: This email address does not look right. It should look like name@example.com.");
    const nested = [{ loc: ["body", "names", 0, "given_name"], msg: "String should have at most 200 characters", type: "string_too_long" }];
    expect(refuse("validation_error", "Invalid request", 422, nested)).toBe("Name: This is too long. At most 200 letters or digits fit.");
    const unknown = [{ loc: ["body", "x_y"], msg: "Input should be a valid dictionary", type: "dict_type" }];
    expect(refuse("validation_error", "Invalid request", 422, unknown)).toBe("Please check this.");
    await i18n.changeLanguage("hi");
    expect(refuse("validation_error", "Invalid request", 422, email)).toBe("ईमेल: यह ईमेल पता सही नहीं लगता। यह name@example.com जैसा होना चाहिए।");
    expect(refuse("validation_error", "Invalid request", 422, unknown)).toBe("कृपया इसे जाँचें।");
    expect(fieldText(nested[0]!)).toBe("यह बहुत लंबा है। ज़्यादा से ज़्यादा 200 अक्षर या अंक आ सकते हैं।");
  });

  it("keeps the server's sentence in English and says the same in Hindi", async () => {
    expect(refuse("already_linked", "You have already claimed a profile in this tree", 409)).toBe("You have already claimed a profile in this tree");
    expect(refuse("weak_password", "Password must be at least 10 characters long")).toBe("Choose a password of at least 10 characters.");
    await i18n.changeLanguage("hi");
    expect(refuse("weak_password", "Password must be at least 10 characters long")).toBe("कम से कम 10 अक्षरों का पासवर्ड चुनें।");
    expect(refuse("collection_full", "A collection holds at most 500 photos")).toBe("एक एल्बम में ज़्यादा से ज़्यादा 500 फ़ोटो रखी जा सकती हैं।");
    expect(refuse("forbidden", "Only a tree owner can delete a tree", 403)).toBe("वंशवृक्ष केवल उसके स्वामी हटा सकते हैं।");
  });

  it("replaces wording meant for programmers", () => {
    expect(refuse("allocation_mismatch", "Allocations do not add up to the shares being partitioned. Set allow_partial=true to record a partial partition.")).not.toMatch(/_/);
    expect(refuse("unprocessable", "target_type and target_id must be given together")).toBe("This could not be saved. Please check what you entered.");
  });

  it("never says “Request failed (500)”, in any language, even for an answer nobody expected", async () => {
    for (const lang of ["en", "hi"]) {
      await i18n.changeLanguage(lang);
      for (const status of [500, 502, 504]) {
        const said = refuse("http_error", `Request failed (${status})`, status);
        expect(said).toBe(i18n.t("errors.server"));
        expect(said).not.toMatch(/\d/);
      }
      expect(refuse("something_new", "Weird thing in x_y", 418)).toBe(i18n.t("errors.generic"));
    }
    // expected outages keep their own explanation
    await i18n.changeLanguage("en");
    expect(refuse("storage_unavailable", "Stored files are temporarily unavailable. Please try again.", 503)).toBe("Stored files are temporarily unavailable. Please try again.");
  });
});
