import type { Plugin } from "vite";

/** What the build should say when a public site would offer visitors no way to write to anyone; null when it does. */
export function missingContactWarning(env: Record<string, unknown>): string | null {
  const set = (name: string) => typeof env[name] === "string" && env[name].trim() !== "";
  if (set("VITE_SUPPORT_EMAIL") || set("VITE_SUPPORT_WHATSAPP")) return null;
  return "No support contact is set, so /contact will say that no address is published yet. Set VITE_SUPPORT_EMAIL or VITE_SUPPORT_WHATSAPP before a public launch (docs/deployment/environment-variables.md).";
}

/** Warns, without failing, when a production build has no published contact (audit item 6). */
export function contactCheck(): Plugin {
  return {
    name: "vanshavali-contact-check",
    apply: "build",
    configResolved(config) {
      const warning = missingContactWarning(config.env);
      if (warning) config.logger.warn(`\n[contact] ${warning}\n`);
    },
  };
}
