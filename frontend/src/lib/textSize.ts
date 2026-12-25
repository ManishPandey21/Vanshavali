/**
 * The reader's text size: "Aa" in the account menu and the public menu (ADR-0050). A preference of
 * this device, like the language: kept in localStorage, never sent to the server. Applied to <html>
 * before the first render, and every size in the app is in rem, so the whole page follows it.
 */
import { useSyncExternalStore } from "react";

export const TEXT_SIZES = ["normal", "large", "largest"] as const;
/** How much larger than normal; the same steps as in index.css. */
export const TEXT_SCALE: Record<(typeof TEXT_SIZES)[number], number> = { normal: 1, large: 1.125, largest: 1.25 };
export type TextSize = (typeof TEXT_SIZES)[number];

const KEY = "vsh_text";
const listeners = new Set<() => void>();

function stored(): TextSize {
  try {
    const v = localStorage.getItem(KEY);
    return TEXT_SIZES.find((s) => s === v) ?? "normal";
  } catch {
    return "normal"; // storage may be unavailable (private mode)
  }
}

let current: TextSize = stored();

function apply() {
  if (current === "normal") delete document.documentElement.dataset.text;
  else document.documentElement.dataset.text = current;
}
apply();

export function setTextSize(size: TextSize) {
  current = size;
  try {
    localStorage.setItem(KEY, size);
  } catch {
    /* applies to this visit only */
  }
  apply();
  listeners.forEach((l) => l());
}

export function useTextSize(): TextSize {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
