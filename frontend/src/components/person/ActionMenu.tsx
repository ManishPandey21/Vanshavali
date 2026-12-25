import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";

/**
 * The "…" beside a page's two main actions: everything else, each as a full-width row with words.
 * A disclosure, not an ARIA menu, so Tab, links and buttons work as everywhere else. Escape and a tap
 * elsewhere close it; focus returns to the button.
 */
export function ActionMenu({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState<number | undefined>(undefined);
  const id = useId();
  // under its button, right edges together, but never past the side of a narrow screen
  useLayoutEffect(() => {
    if (!open || !root.current || !panel.current) return;
    const at = root.current.getBoundingClientRect();
    const width = panel.current.offsetWidth;
    const room = document.documentElement.clientWidth - width - 12;
    setLeft(Math.max(12, Math.min(at.right - width, room)) - at.left);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="grid size-11 place-items-center rounded-lg border border-stone-400 bg-white text-ink hover:bg-parchment-deep"
      >
        <MoreHorizontal className="size-5" aria-hidden />
      </button>
      <div ref={panel} id={id} hidden={!open} style={{ left }} className="absolute z-20 mt-1 w-72 max-w-[calc(100vw-3rem)] rounded-xl border border-stone-200 bg-white p-2 shadow-lg">
        {open && children(() => setOpen(false))}
      </div>
    </div>
  );
}

/** One row of an ActionMenu, shared by its links and buttons. */
export const menuItem = "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-base text-ink hover:bg-parchment-deep";
