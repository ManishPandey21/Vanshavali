import { describe, expect, it } from "vitest";
import { missingContactWarning } from "./contactCheck";
import { whatsAppContact } from "./siteInfo";

describe("published contacts", () => {
  it("accepts a WhatsApp number only with its country code, and never repairs one", () => {
    expect(whatsAppContact("+91 90000-00000")).toEqual({ label: "+91 90000 00000", href: "https://wa.me/919000000000" });
    expect(whatsAppContact("+441632960000")?.href).toBe("https://wa.me/441632960000");
    for (const bad of [undefined, "", "9000000000", "javascript:alert(1)", "919000000000?text=x", "+91 90000 0000O"]) expect(whatsAppContact(bad), String(bad)).toBeNull();
  });

  it("makes the build warn while a visitor would have nobody to write to", () => {
    expect(missingContactWarning({})).toMatch(/VITE_SUPPORT_EMAIL or VITE_SUPPORT_WHATSAPP/);
    expect(missingContactWarning({ VITE_SUPPORT_EMAIL: " " })).not.toBeNull();
    expect(missingContactWarning({ VITE_SUPPORT_EMAIL: "help@example.org" })).toBeNull();
    expect(missingContactWarning({ VITE_SUPPORT_WHATSAPP: "+919000000000" })).toBeNull();
  });
});
