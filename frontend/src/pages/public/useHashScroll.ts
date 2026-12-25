import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * Arriving at /about#how from another page: the section renders after the browser's own hash
 * scroll, so scroll to it and move focus to its heading.
 */
export function useHashScroll() {
  const { hash } = useLocation();
  useEffect(() => {
    const id = hash.slice(1);
    if (!/^[a-z-]+$/.test(id)) return;
    const frame = requestAnimationFrame(() => {
      const section = document.getElementById(id);
      if (!section) return;
      section.scrollIntoView?.();
      const heading = section.querySelector<HTMLElement>("h2");
      if (heading) {
        if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [hash]);
}
