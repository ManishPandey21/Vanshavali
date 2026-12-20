import { describe, expect, it } from "vitest";
import { formatPhone, isValidEmail, normalizePhone } from "./contacts";

describe("contact helpers (ADR-0041)", () => {
  it.each([
    ["98765 43210", "+919876543210"],
    ["098765-43210", "+919876543210"],
    ["91 98765 43210", "+919876543210"],
    ["+91 (98765) 43210", "+919876543210"],
    ["0044 20 7946 0958", "+442079460958"],
    ["+1 415 555 0100", "+14155550100"],
  ])("reads %s as %s", (typed, e164) => {
    expect(normalizePhone(typed)).toBe(e164);
  });

  it.each(["", "12345", "5876543210", "+0123456789", "98765 4321O", "phone"])("refuses %j", (typed) => {
    expect(normalizePhone(typed)).toBeNull();
  });

  it("checks email like the server", () => {
    expect(isValidEmail(" asha@example.com ")).toBe(true);
    expect(isValidEmail("asha@example")).toBe(false);
    expect(isValidEmail("a b@example.com")).toBe(false);
  });

  it("groups an Indian number for display only", () => {
    expect(formatPhone("+919876543210")).toBe("+91 98765 43210");
    expect(formatPhone("+14155550100")).toBe("+14155550100");
  });
});
