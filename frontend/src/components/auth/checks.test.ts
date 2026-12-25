import { describe, expect, it } from "vitest";
import { emailProblem, phoneProblem } from "./checks";

describe("sign-in field checks", () => {
  it.each([
    ["", "emailMissing"],
    ["  ", "emailMissing"],
    ["asha", "emailInvalid"],
    ["asha@example", "emailInvalid"],
    ["asha @example.com", "emailInvalid"],
    [" asha@example.com ", null],
    ["a.b+c@mail.example.co.in", null],
  ])("email %j → %s", (v, problem) => expect(emailProblem(v)).toBe(problem));

  it.each([
    ["", "phoneMissing"],
    ["98765 43210", null],
    ["098765-43210", null],
    ["+91 98765 43210", null],
    ["0091 9876543210", null],
    ["919876543210", null],
    ["९८७६५४३२१०", null],
    ["98765", "phoneInvalid"],
    ["98765432101", "phoneInvalid"],
    ["+91 12345 67890", "phoneAbroad"],
    ["+44 7700 900123", "phoneAbroad"],
    ["415 555 0132", "phoneAbroad"],
  ])("phone %j → %s", (v, problem) => expect(phoneProblem(v)).toBe(problem));
});
