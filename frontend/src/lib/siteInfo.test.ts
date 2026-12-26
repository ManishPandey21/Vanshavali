import { describe, expect, it, vi } from "vitest";
import { plainEmail, siteInfo, whatsAppContact } from "./siteInfo";

describe("published contacts", () => {
  it("accepts a WhatsApp number only with its country code, and never repairs one", () => {
    expect(whatsAppContact("+91 90000-00000")).toEqual({ label: "+91 90000 00000", href: "https://wa.me/919000000000" });
    expect(whatsAppContact("+441632960000")?.href).toBe("https://wa.me/441632960000");
    for (const bad of [undefined, "", "9000000000", "javascript:alert(1)", "919000000000?text=x", "+91 90000 0000O"]) expect(whatsAppContact(bad), String(bad)).toBeNull();
  });

  it("publishes the owner's contacts, and a malformed replacement never hides them", () => {
    expect(siteInfo()).toMatchObject({
      supportEmail: "support@vanshavali.app",
      grievanceEmail: "grievance@vanshavali.app",
      privacyEmail: "grievance@vanshavali.app",
      supportWhatsApp: { label: "+91 95603 04690", href: "https://wa.me/919560304690" },
      grievanceName: null,
      operatorName: null,
    });
    vi.stubEnv("VITE_SUPPORT_EMAIL", "help@example.org?bcc=x");
    vi.stubEnv("VITE_SUPPORT_WHATSAPP", "9000000000");
    vi.stubEnv("VITE_GRIEVANCE_EMAIL", "redress@example.org");
    expect(siteInfo()).toMatchObject({ supportEmail: "support@vanshavali.app", supportWhatsApp: { href: "https://wa.me/919560304690" }, grievanceEmail: "redress@example.org", privacyEmail: "redress@example.org" });
    vi.unstubAllEnvs();
  });

  it("accepts only a plain email address", () => {
    expect(plainEmail("  privacy@example.org ")).toBe("privacy@example.org");
    for (const bad of [undefined, "", "javascript:alert(1)", "not an email", "a@b", "x@y.zz?subject=<b>", "a@b.cc?cc=other@example.org", '"x"@y.zz', "a b@c.dd"]) expect(plainEmail(bad), String(bad)).toBeNull();
  });
});
