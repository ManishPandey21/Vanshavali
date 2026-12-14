import { describe, expect, it } from "vitest";
import { horaAppUrl } from "./hora";

describe("horaAppUrl", () => {
  it("accepts a plain HTTPS address", () => {
    expect(horaAppUrl("https://hora.example.org")).toBe("https://hora.example.org/");
    expect(horaAppUrl("  https://example.org/hora/  ")).toBe("https://example.org/hora/");
  });

  it("ignores anything else, so a bad build setting never becomes a link", () => {
    for (const bad of [undefined, "", "   ", "http://hora.example.org", "javascript:alert(1)", "data:text/html,x", "//hora.example.org", "hora.example.org", "https://user:pass@hora.example.org"]) {
      expect(horaAppUrl(bad), String(bad)).toBeNull();
    }
  });
});
