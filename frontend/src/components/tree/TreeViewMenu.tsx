import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import type { Lineage } from "../../api/types";
import { LineageToggle } from "../../pages/tree/person/FamilyTab";
import { Button } from "../ui/Button";

export type TreeScope = "close" | "family" | "complete" | "connected" | "ancestors" | "descendants";
const SCOPES: readonly TreeScope[] = ["close", "family", "complete", "connected", "ancestors", "descendants"];
const LABEL: Record<TreeScope, string> = {
  close: "treeView.closeFamily",
  family: "everyday.userTree",
  complete: "everyday.completeTree",
  connected: "treeView.scope.connected",
  ancestors: "treeView.ancestors",
  descendants: "treeView.descendants",
};

/** Everything about how the tree is drawn, in one menu (UX audit B2): who, how, and which family ties. */
export function TreeViewMenu({
  scope,
  view,
  lineage,
  onScope,
  onView,
  onLineage,
}: {
  scope: TreeScope;
  view: "chart" | "list";
  /** null where the tie filter does not apply (the complete family) */
  lineage: Lineage[] | null;
  onScope: (s: TreeScope) => void;
  onView: (v: "chart" | "list") => void;
  onLineage: (l: Lineage[]) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const row = (on: boolean) =>
    `flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-base ${on ? "bg-kumkum-50 font-semibold text-kumkum-800" : "hover:bg-parchment-deep"}`;
  const dot = (on: boolean) => <span aria-hidden className={`size-3 shrink-0 rounded-full border-2 ${on ? "border-kumkum-700 bg-kumkum-700" : "border-stone-400"}`} />;
  return (
    <div ref={wrap} className="relative inline-block">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 text-base font-medium hover:bg-parchment-deep"
      >
        <SlidersHorizontal className="size-5" aria-hidden />
        {t("treeView.menuNow", { what: t(LABEL[scope]) })}
        <ChevronDown className={`size-4 ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div id={id} className="absolute left-0 z-30 mt-2 max-h-[70dvh] w-[min(22rem,calc(100vw-2rem))] space-y-4 overflow-y-auto rounded-xl border border-stone-300 bg-white p-4 shadow-xl">
          <div role="group" aria-label={t("treeView.showWhat")}>
            <p className="mb-1 text-sm font-semibold text-ink-muted" aria-hidden>
              {t("treeView.showWhat")}
            </p>
            {SCOPES.map((s) => (
              <button key={s} type="button" aria-pressed={scope === s} className={row(scope === s)} onClick={() => onScope(s)}>
                {dot(scope === s)}
                {t(LABEL[s])}
              </button>
            ))}
          </div>
          {scope !== "close" && (
            <div role="group" aria-label={t("treeView.viewMode")}>
              <p className="mb-1 text-sm font-semibold text-ink-muted" aria-hidden>
                {t("treeView.viewMode")}
              </p>
              {(["chart", "list"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} className={row(view === v)} onClick={() => onView(v)}>
                  {dot(view === v)}
                  {t(`treeView.${v}`)}
                </button>
              ))}
            </div>
          )}
          {lineage && (
            <div>
              <p className="mb-2 text-sm font-semibold text-ink-muted" aria-hidden>
                {t("lineage.label")}
              </p>
              <LineageToggle value={lineage} onChange={onLineage} />
            </div>
          )}
          <Button className="w-full" onClick={() => { setOpen(false); button.current?.focus(); }}>
            {t("treeView.done")}
          </Button>
        </div>
      )}
    </div>
  );
}
