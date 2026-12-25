import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";

/**
 * Filters of a list. On a phone they sit behind one "Filter" button, so the list itself comes first
 * (audit item 44); wider screens show them straight away. A filter that is on is always named beside
 * the button, with a way to clear it.
 */
export function FilterPanel({ active, onClear, children, className = "" }: { /** what is filtered now, in words */ active?: string | null; onClear?: () => void; children: ReactNode; className?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <div className="mb-3 flex flex-wrap items-center gap-2 sm:hidden">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-400 bg-white px-4 text-base font-medium">
          <SlidersHorizontal className="size-5" aria-hidden />
          {t("ppl.filter.open")}
          <ChevronDown className={`size-5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {active && onClear && (
          <button type="button" onClick={onClear} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-kumkum-700 bg-kumkum-50 px-4 text-base text-kumkum-800">
            {active}
            <X className="size-4" aria-hidden />
            <span className="sr-only">{t("ppl.filter.clear")}</span>
          </button>
        )}
      </div>
      <div id={id} className={open ? "" : "hidden sm:block"}>
        {children}
      </div>
    </div>
  );
}
