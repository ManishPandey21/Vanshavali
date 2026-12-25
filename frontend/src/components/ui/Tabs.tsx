import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface TabDef {
  id: string;
  label: ReactNode;
  count?: number;
  /** Heading for this tab inside the "more sections" menu (see `primaryIds`). */
  group?: string;
}

/** WAI-ARIA tabs with roving tabindex and arrow/Home/End keys. Scrolls horizontally on mobile. */
export function Tabs({
  tabs,
  active,
  onChange,
  label,
  children,
  primaryIds,
  morePlaceholder = "…",
}: {
  tabs: TabDef[];
  active: string;
  onChange: (id: string) => void;
  label: string;
  children: ReactNode;
  primaryIds?: string[];
  /** First, unselectable entry of the "more sections" menu, e.g. "Choose a section". */
  morePlaceholder?: string;
}) {
  const base = useId();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  // The selection is mirrored locally so the roving tabindex updates within the key event. Callers
  // often keep `active` in the URL, and router updates render in a transition: without this, a Tab
  // pressed right after an arrow key could land on the previously selected tab.
  const [current, setCurrent] = useState(active);
  const [prevActive, setPrevActive] = useState(active);
  if (active !== prevActive) {
    setPrevActive(active);
    setCurrent(active);
  }
  const select = (id: string) => {
    setCurrent(id);
    onChange(id);
  };
  const onKey = (e: KeyboardEvent) => {
    const navigationTabs = primaryIds ? tabs.filter((tab) => primaryIds.includes(tab.id) || tab.id === current) : tabs;
    const i = navigationTabs.findIndex((t) => t.id === current);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % navigationTabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + navigationTabs.length) % navigationTabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = navigationTabs.length - 1;
    if (next >= 0) {
      e.preventDefault();
      select(navigationTabs[next].id);
      refs.current[navigationTabs[next].id]?.focus();
    }
  };
  const visible = primaryIds ? tabs.filter((tab) => primaryIds.includes(tab.id) || tab.id === current) : tabs;
  const extra = primaryIds ? tabs.filter((tab) => !primaryIds.includes(tab.id)) : [];
  const groups = [...new Set(extra.map((tab) => tab.group ?? ""))];
  const option = (tab: TabDef) => <option key={tab.id} value={tab.id}>{tab.label}</option>;
  return (
    <div>
      {extra.length > 0 && <label className="mb-2 flex flex-wrap items-center gap-2 text-base font-medium">
        {label}
        <select className="min-h-11 max-w-full rounded-lg border border-stone-300 bg-white px-3 py-2" value={extra.some((tab) => tab.id === active) ? active : ""} onChange={(e) => select(e.target.value)}>
          <option value="" disabled>{morePlaceholder}</option>
          {groups.map((g) =>
            g ? (
              <optgroup key={g} label={g}>
                {extra.filter((tab) => tab.group === g).map(option)}
              </optgroup>
            ) : (
              extra.filter((tab) => !tab.group).map(option)
            ),
          )}
        </select>
      </label>}
      <div
        role="tablist"
        aria-label={label}
        className="relative no-scrollbar -mx-4 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-stone-300 px-4 sm:mx-0 sm:px-0"
      >
        {visible.map((tab) => {
          const selected = tab.id === current;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                refs.current[tab.id] = el;
              }}
              role="tab"
              type="button"
              id={`${base}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`${base}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.id)}
              onKeyDown={onKey}
              className={`-mb-px shrink-0 min-h-11 border-b-2 px-3 py-2 text-base font-medium ${
                selected ? "border-kumkum-700 text-kumkum-800" : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              {tab.label}
              {tab.count !== undefined && <span className="ml-1.5 rounded-full bg-stone-100 px-1.5 text-xs text-ink-muted">{tab.count}</span>}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${base}-panel-${active}`} aria-labelledby={`${base}-tab-${active}`} className="pt-4" tabIndex={0}>
        {children}
      </div>
    </div>
  );
}
