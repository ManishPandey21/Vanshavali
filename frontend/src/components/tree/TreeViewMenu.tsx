import { useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronsDown, ChevronsUp, List, Network, SlidersHorizontal, Users } from "lucide-react";
import type { Lineage } from "../../api/types";
import { SIDES, type Side } from "../../lib/familyFocus";
import { LineageToggle } from "../../pages/tree/person/FamilyTab";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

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
 * tablet width up, one tap each; a phone has no room for them, so there they open as a sheet that
 * closes as soon as something is chosen. Which kinds of ties to follow is a rare wish: "Advanced".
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
  const button = useRef<HTMLButtonElement>(null);
  const seg = (on: boolean, strong: boolean) =>
    `inline-flex min-h-10 items-center gap-1.5 rounded-md px-3 text-sm pointer-coarse:min-h-11 ${on ? (strong ? "bg-kumkum-700 font-semibold text-white" : "bg-parchment-deep font-semibold") : "hover:bg-parchment-deep"}`;
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const advanced = lineage && (
    <details className="min-w-0 open:w-full sm:open:w-auto" open={lineage.length > 0 || undefined}>
      <summary className="inline-flex min-h-10 cursor-pointer items-center rounded-lg px-3 text-sm font-medium text-kumkum-800 underline-offset-4 hover:underline pointer-coarse:min-h-11 max-sm:px-0 max-sm:text-base">{t("chart.advanced")}</summary>
      <div className="py-2">
        <LineageToggle value={lineage} onChange={onLineage} />
      </div>
    </details>
  );
  return (
    <>
      <div className="hidden flex-wrap items-center gap-2 sm:flex">
        <div role="group" aria-label={t("treeView.showWhat")} className="inline-flex max-w-full flex-wrap rounded-lg border border-stone-300 bg-white p-0.5">
          {SCOPES.map((s) => {
            const Icon = ICON[s];
            return (
              <button key={s} type="button" title={t(`treeView.scopeHint.${s}`)} aria-pressed={scope === s} className={seg(scope === s, true)} onClick={() => onScope(s)}>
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
        {advanced}
      </div>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg border border-stone-400 bg-white px-3 text-left text-base font-medium hover:bg-parchment-deep sm:hidden"
      >
        <SlidersHorizontal className="size-5 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{t("treeView.menuNow", { what: t(LABEL[scope]) })}</span>
        <ChevronDown className="size-4 shrink-0" aria-hidden />
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={t("treeView.menu")}
        size="sm"
        footer={
          <Button className="w-full" onClick={close}>
            {t("treeView.done")}
          </Button>
        }
      >
        <div className="space-y-4">
          <Choices label={t("treeView.showWhat")} all={SCOPES.map((s) => [s, t(LABEL[s]), t(`treeView.scopeHint.${s}`)])} now={scope} onChoose={(s) => { onScope(s); close(); }} />
          {scope !== "close" && <Choices label={t("treeView.viewMode")} all={[["chart", t("treeView.chart")], ["list", t("treeView.list")]]} now={view} onChoose={(v) => { onView(v); close(); }} />}
          {side && <Choices label={t("treeView.side.label")} all={SIDES.map((s) => [s, t(`treeView.side.${s}`)])} now={side} onChoose={(s) => { onSide(s); close(); }} />}
          {advanced}
        </div>
      </Dialog>
    </>
  );
}

function Choices<T extends string>({ label, all, now, onChoose }: { label: ReactNode & string; all: [value: T, name: string, hint?: string][]; now: T; onChoose: (v: T) => void }) {
  const id = useId();
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1 text-sm font-semibold text-ink-muted" aria-hidden>
        {label}
      </p>
      {all.map(([v, name, hint]) => (
        <button
          key={v}
          type="button"
          aria-pressed={now === v}
          aria-labelledby={`${id}-${v}`}
          aria-describedby={hint ? `${id}-${v}-hint` : undefined}
          data-autofocus={now === v || undefined}
          onClick={() => onChoose(v)}
          className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-base ${now === v ? "bg-kumkum-50 font-semibold text-kumkum-800" : "hover:bg-parchment-deep"}`}
        >
          <span aria-hidden className={`size-3 shrink-0 rounded-full border-2 ${now === v ? "border-kumkum-700 bg-kumkum-700" : "border-stone-400"}`} />
          <span className="min-w-0">
            <span id={`${id}-${v}`} className="block">
              {name}
            </span>
            {hint && (
              <span id={`${id}-${v}-hint`} className="block text-sm leading-snug font-normal text-ink-muted">
                {hint}
              </span>
            )}
          </span>
        </button>
      ))}
    </div>
  );
}
