/**
 * The family a signed-out visitor sketches on the landing page ("plant your tree"), carried into
 * onboarding after they create an account. It is kept in this browser for 48 hours, so it is still
 * there in the new tab an emailed link opens (ADR-0050 §7). Nothing is sent to the server until the
 * user confirms the family-data statement in onboarding (ADR-0011). It is erased once onboarding
 * saves it, on "Clear", on sign-out and when it has expired (threat T101).
 */

export interface TreeDraft {
  self: string;
  father: string;
  mother: string;
  grandfather: string;
}

export const EMPTY_DRAFT: TreeDraft = { self: "", father: "", mother: "", grandfather: "" };

export const DRAFT_KEY = "vsh.treeDraft";
export const DRAFT_TTL_MS = 48 * 60 * 60 * 1000;
const MAX = 120;

function clean(v: unknown): string {
  return typeof v === "string" ? v.slice(0, MAX) : "";
}

export function hasDraft(d: TreeDraft | null): d is TreeDraft {
  return !!d && Object.values(d).some((v) => v.trim() !== "");
}

/** The stored draft with its time stamp; anything expired, unreadable or from the future is erased. */
function read(): { draft: TreeDraft; savedAt: number } | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    let v: Record<string, unknown> = {};
    try {
      v = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
    } catch {
      /* not ours any more: erased below */
    }
    const draft = { self: clean(v.self), father: clean(v.father), mother: clean(v.mother), grandfather: clean(v.grandfather) };
    const age = typeof v.savedAt === "number" ? Date.now() - v.savedAt : NaN;
    if (hasDraft(draft) && age >= 0 && age < DRAFT_TTL_MS) return { draft, savedAt: v.savedAt as number };
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage unavailable (private mode, blocked): there is simply no draft */
  }
  return null;
}

export function loadDraft(): TreeDraft | null {
  return read()?.draft ?? null;
}

/** Erases a draft that is too old. Called when the site opens, whichever page that is. */
export function expireDraft(): void {
  read();
}

export function saveDraft(d: TreeDraft): void {
  try {
    if (!hasDraft(d)) {
      window.localStorage.removeItem(DRAFT_KEY);
      return;
    }
    // looking at the page again is not typing: only a change starts the 48 hours afresh
    const before = read();
    const same = before && (Object.keys(EMPTY_DRAFT) as (keyof TreeDraft)[]).every((k) => before.draft[k] === clean(d[k]));
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...d, savedAt: same ? before.savedAt : Date.now() }));
  } catch {
    /* storage unavailable (private mode, blocked): the draft simply isn't carried over */
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

/** "Aarav Kumar Sharma" → { given: "Aarav Kumar", surname: "Sharma" }. */
export function splitFullName(full: string | undefined): { given: string; surname: string } {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { given: parts[0] ?? "", surname: "" };
  return { given: parts.slice(0, -1).join(" "), surname: parts[parts.length - 1] ?? "" };
}
