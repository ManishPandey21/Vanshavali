import type { TFunction } from "i18next";
import type { components } from "../api/schema";

/** Why two people may be the same person, in the reader's language (UX audit B10). */
export function duplicateReason(r: components["schemas"]["DuplicateReason"], t: TFunction): string {
  return t(`duplicates.reason.${r.code}`, { a: r.a, b: r.b });
}
