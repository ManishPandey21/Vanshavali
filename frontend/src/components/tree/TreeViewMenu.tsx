import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronsDown, ChevronsUp, List, Network, SlidersHorizontal, Users } from "lucide-react";
import type { Lineage } from "../../api/types";
import { SIDES, type Side } from "../../lib/familyFocus";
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

const ICON: Record<TreeScope, typeof Users> = { close: Users, family: ChevronsDown, complete: ChevronsDown, connected: ChevronsDown, ancestors: ChevronsUp, descendants: ChevronsDown };

/**
 * How the tree is drawn: who, chart or list, and which family ties. The choices stay in sight from
 * tablet width up, one tap each; a phone has no room for them, so there they open as a sheet.
 */
export function TreeViewMenu({
  scope,
  view,
  lineage,
  side,
  onSide,
  onScope,
  onView,
  onLineage,
}: {
  scope: TreeScope;
  view: "chart" | "list";
  /** null where the tie filter does not apply (the complete family) */
  lineage: Lineage[] | null;
  /** Whose ancestors are shown; null where the view has no ancestors to choose from */
  side: Side | null;
  onSide: (s: Side) => void;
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
  const seg = (on: boolean, strong: boolean) =>
    `inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-sm pointer-coarse:min-h-11 ${on ? (strong ? "bg-kumkum-700 font-semibold text-white" : "bg-parchment-deep font-semibold") : "hover:bg-parchment-deep"}`;
  const choose = (act: () => void) => () => {
    act();
    setOpen(false);
    button.current?.focus();
  };
  return (
    <>
    <div className="hidden flex-wrap items-center gap-2 sm:flex">
      <div role="group" aria-label={t("treeView.showWhat")} className="inline-flex max-w-full flex-wrap rounded-lg border border-stone-300 bg-white p-0.5">
        {SCOPES.map((s) => {
          const Icon = ICON[s];
          return (
            <button key={s} type="button" aria-pressed={scope === s} className={seg(scope === s, true)} onClick={() => onScope(s)}>
              <Icon className="size-4" aria-hidden />
              {t(LABEL[s])}
            </button>
          );
        })}
      </div>
      {scope !== "close" && (
        <div role="group" aria-label={t("treeView.viewMode")} className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5">
          {(["chart", "list"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} className={seg(view === v, false)} onClick={() => onView(v)}>
              {v === "chart" ? <Network className="size-4" aria-hidden /> : <List className="size-4" aria-hidden />}
              {t(`treeView.${v}`)}
            </button>
          ))}
        </div>
      )}
      {side && (
        <div role="group" aria-label={t("treeView.side.label")} className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5">
          {SIDES.map((s) => (
            <button key={s} type="button" aria-pressed={side === s} className={seg(side === s, false)} onClick={() => onSide(s)}>
              {t(`treeView.side.${s}`)}
            </button>
          ))}
        </div>
      )}
      {lineage && <LineageToggle value={lineage} onChange={onLineage} />}
    </div>
    <div ref={wrap} className="sm:hidden">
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
        <div id={id} className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] space-y-4 overflow-y-auto rounded-t-2xl border border-stone-300 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl">
          <div role="group" aria-label={t("treeView.showWhat")}>
            <p className="mb-1 text-sm font-semibold text-ink-muted" aria-hidden>
              {t("treeView.showWhat")}
            </p>
            {SCOPES.map((s) => (
              <button key={s} type="button" aria-pressed={scope === s} className={row(scope === s)} onClick={choose(() => onScope(s))}>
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
                <button key={v} type="button" aria-pressed={view === v} className={row(view === v)} onClick={choose(() => onView(v))}>
                  {dot(view === v)}
                  {t(`treeView.${v}`)}
                </button>
              ))}
            </div>
          )}
          {side && (
            <div role="group" aria-label={t("treeView.side.label")}>
              <p className="mb-1 text-sm font-semibold text-ink-muted" aria-hidden>
                {t("treeView.side.label")}
              </p>
              {SIDES.map((s) => (
                <button key={s} type="button" aria-pressed={side === s} className={row(side === s)} onClick={choose(() => onSide(s))}>
                  {dot(side === s)}
                  {t(`treeView.side.${s}`)}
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
    </>
  );
}
