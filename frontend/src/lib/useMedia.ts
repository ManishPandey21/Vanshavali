import { useSyncExternalStore } from "react";

/** Whether a media query matches now; false where there is no `matchMedia` (tests). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const mq = window.matchMedia?.(query);
      mq?.addEventListener?.("change", changed);
      return () => mq?.removeEventListener?.("change", changed);
    },
    () => !!window.matchMedia?.(query).matches,
    () => false,
  );
}
/** Too narrow for a chart and a panel side by side: details open as a sheet over the chart. */
export const NARROW = "(max-width: 1023px)";
