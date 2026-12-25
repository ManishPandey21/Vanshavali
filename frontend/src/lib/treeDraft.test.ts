import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_KEY, DRAFT_TTL_MS, EMPTY_DRAFT, clearDraft, expireDraft, loadDraft, saveDraft } from "./treeDraft";

const sketch = { self: "Asha Iyer", father: "Ravi", mother: "", grandfather: "" };
const stored = () => window.localStorage.getItem(DRAFT_KEY);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-25T06:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("treeDraft (ADR-0050 §7, threat T101)", () => {
  it("is shared by every tab of this browser, not one tab only", () => {
    saveDraft(sketch);
    expect(loadDraft()).toEqual(sketch);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("is erased after 48 hours, not merely hidden", () => {
    saveDraft(sketch);
    vi.advanceTimersByTime(DRAFT_TTL_MS - 1000);
    expect(loadDraft()).toEqual(sketch);
    vi.advanceTimersByTime(1000);
    expect(loadDraft()).toBeNull();
    expect(stored()).toBeNull();
  });

  it("is erased when the site opens on any page, once it is too old", () => {
    saveDraft(sketch);
    vi.advanceTimersByTime(DRAFT_TTL_MS);
    expireDraft();
    expect(stored()).toBeNull();
  });

  it("does not live longer because the page was looked at again", () => {
    saveDraft(sketch);
    vi.advanceTimersByTime(DRAFT_TTL_MS / 2);
    saveDraft({ ...sketch }); // the landing page saves what it has just loaded
    vi.advanceTimersByTime(DRAFT_TTL_MS / 2);
    expect(loadDraft()).toBeNull();
  });

  it("starts the 48 hours afresh when a name changes", () => {
    saveDraft(sketch);
    vi.advanceTimersByTime(DRAFT_TTL_MS / 2);
    saveDraft({ ...sketch, mother: "Lalitha" });
    vi.advanceTimersByTime(DRAFT_TTL_MS / 2);
    expect(loadDraft()?.mother).toBe("Lalitha");
  });

  it("is erased on Clear and when every name is removed", () => {
    saveDraft(sketch);
    clearDraft();
    expect(stored()).toBeNull();
    saveDraft(sketch);
    saveDraft(EMPTY_DRAFT);
    expect(stored()).toBeNull();
  });

  it.each([["{"], ["null"], [JSON.stringify(sketch)], [JSON.stringify({ ...sketch, savedAt: Date.parse("2030-01-01") })]])("erases what it cannot date: %s", (raw) => {
    window.localStorage.setItem(DRAFT_KEY, raw);
    expect(loadDraft()).toBeNull();
    expect(stored()).toBeNull();
  });
});
