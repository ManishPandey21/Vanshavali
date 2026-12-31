// What a payload may not contain (ADR-0051 §7).

/** The film never fetches anything: every `src` is a picture embedded in the payload. */
export function picturesAreEmbedded(value) {
  if (Array.isArray(value)) return value.every(picturesAreEmbedded);
  if (!value || typeof value !== "object") return true;
  return Object.entries(value).every(([key, v]) => (key === "src" && v != null ? typeof v === "string" && /^data:image\/(png|jpeg|webp|gif);base64,/.test(v) : picturesAreEmbedded(v)));
}
