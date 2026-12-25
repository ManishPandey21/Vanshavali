import type { TFunction } from "i18next";
import { formatDate } from "./dates";
import type { GenealogicalDate, RevisionOut } from "../api/types";

/** Fields that hold ids or codes: shown only under "Details". */
const CODES = new Set(["script", "language", "scripts_used", "primary_language", "field_privacy", "origin", "deleted_at", "erased_at", "utc_offset_minutes", "lineage"]);
export const isTechnical = (field: string, value?: unknown) =>
  CODES.has(field) || /(_id|_ids|_code|_json|_from|_to)$/.test(field) || /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(typeof value === "string" ? value : "");

const ENUM: Record<string, string> = {
  profile_status: "enum.profileStatus",
  sex_at_birth: "enum.sex",
  evidence_status: "enum.evidence",
  privacy_level: "enum.privacy",
  confidence: "enum.confidence",
  location_precision: "enum.locationPrecision",
  category: "enum.lifeEventCategory",
  significance: "enum.significance",
};
const TYPE: Partial<Record<RevisionOut["record_type"], string>> = { name: "enum.nameType", event: "enum.eventType", relationship: "enum.relType" };

/** One value as the family would say it, in the reader's language. */
export function historyValue(t: TFunction, lang: string, record: RevisionOut["record_type"], field: string, v: unknown): string {
  // "Unnamed" is what the server keeps until somebody has a name
  if (v === null || v === undefined || v === "" || (field === "preferred_display_name" && v === "Unnamed")) return t("ppl.hist.empty");
  if (typeof v === "boolean") return t(v ? "ppl.hist.yes" : "ppl.hist.no");
  const group = field === "type" ? TYPE[record] : ENUM[field];
  if (group && typeof v === "string") return t(`${group}.${v}`, { defaultValue: v.replace(/_/g, " ") });
  if (Array.isArray(v)) return v.map((x) => historyValue(t, lang, record, field, x)).join(", ");
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("precision" in o && ("year" in o || "original_text" in o)) return formatDate(o as unknown as GenealogicalDate, t, lang);
    if ("value" in o && typeof o.value === "string") return o.value;
    return Object.values(o)
      .filter((x) => x !== null && x !== undefined && typeof x !== "object")
      .join(", ");
  }
  return String(v);
}
