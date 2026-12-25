/** Bring what was just made into view and put the reader at its start. Slides only when motion is welcome. */
export function goTo(el: HTMLElement | null) {
  if (!el) return;
  const still = typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.focus({ preventScroll: true });
  el.scrollIntoView?.({ behavior: still ? "auto" : "smooth", block: "start" });
}
