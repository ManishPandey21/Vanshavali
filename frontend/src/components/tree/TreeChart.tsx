import { flushSync } from "react-dom";
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Expand, LocateFixed, Move, Minus, Plus, RotateCcw, Scan, X } from "lucide-react";
import type { GraphNode, GraphOut } from "../../api/types";
import { useTextZoom } from "../../lib/textSize";
import { NODE_H, NODE_W, layoutGraph, neighbour, type Layout } from "../../lib/treeLayout";
import { useMe } from "../../api/hooks/auth";
import { arrangeFamilyLayout, moveFamilyBlock } from "../../lib/familyArrangement";
import { routeFamily, routeFamilyUnits, parentRouteKey, linkRouteKey, type FamilyRoute } from "../../lib/familyRoutes";
import { familyLines } from "../../lib/familyLines";
import { EXPORT_EVENT } from "../../lib/exportChart";
import { FamilyConnectors, lineageDash } from "./FamilyConnectors";
import { KEY_HEIGHT, KEY_WIDTH, LineKey, LineKeyDrawing, MoreKey } from "./LineKey";
import { ChartCard, type CardActions, type CardSize } from "./ChartCard";
import { BranchNames } from "./BranchNames";
import { buttonClass } from "../ui/Button";

const Connectors = memo(FamilyConnectors);

const PAN_STEP = 120;
const FLOAT = "grid size-11 place-items-center bg-white text-ink hover:bg-parchment-deep";
const TOOL = buttonClass("secondary", "sm");
/** Above this many people only what is on screen is drawn (the layout still holds everyone). */
const CULL_ABOVE = 250;
/**
 * The card's three sizes (ADR-0050 §1). Under the first zoom its small print is too small to read, so
 * the name grows and the rest steps back; under the second no name could be read, so people are dots
 * and the branches are named instead.
 */
const FULL_SCALE = 0.62;
const DOT_SCALE = 0.42;
/** A small family has room for names further out: only the name is left on the card, as large as it goes. */
const SMALL_FAMILY = 40;
const NAME_SCALE = 0.5;
const SMALL_DOT_SCALE = 0.34;
/** On a phone everyone is shown at once from this scale on: the smallest name is then still 11px. */
const PHONE = 640;
const PHONE_FIT = 0.5;
/** …and from here on the whole card, or name and relation in larger letters: nothing under 11px. */
const PHONE_FULL = 0.96;
const PHONE_COMPACT = 0.69;
/** A finger or mouse that moved less than this has pressed a card; further, it drags the chart. */
const DRAG_FROM = 8;
/** What the round controls cover in the lower right corner. */
const controls = (zoomed: number) => ({ w: 16 + 44 * zoomed, h: 16 + 176 * zoomed });
/** Names are comfortable to read from here on: the zoom a search, the keyboard or a double tap goes to. */
export const READABLE = 0.85;
/** How many people one look at the chart asks about ("what are they to me?"). */
const ASK_AT_ONCE = 60;

/**
 * SVG generation-row chart with pan (drag), zoom (wheel / buttons), collapse/expand per node and
 * roving-focus keyboard navigation: arrows move between people, Enter opens the profile,
 * Space toggles collapse.
 */
export function TreeChart({
  graph,
  layout: givenLayout,
  viewKey,
  centreOn,
  onOpen,
  onSelect,
  selectedId,
  collapsed,
  onToggleCollapse,
  onExpandAll,
  youId,
  heightClass = "h-[max(300px,calc(100dvh-21rem))]",
  minOpenScale,
  layoutKey,
  familyControl,
  onFamilyToggle,
  onFullScreen,
}: {
  /** An ancestor or descendant graph, laid out here… */
  graph?: GraphOut;
  /** …or a layout computed by the caller (the complete family, `lib/familyLayout`). */
  layout?: Layout;
  /** With `layout`: the view is re-fitted only when this changes, not each time more people load. */
  viewKey?: string;
  /** With `layout`: bring this node to the middle and focus it (`seq` makes repeats count). */
  centreOn?: { id: string; seq: number } | null;
  onOpen: (personId: string) => void;
  /** When given, a click selects the person (e.g. for a side panel); Enter still opens the profile. */
  onSelect?: (personId: string) => void;
  selectedId?: string | null;
  collapsed: ReadonlySet<string>;
  onToggleCollapse: (id: string) => void;
  /** Opens every folded branch; offered only while one is folded. */
  onExpandAll?: () => void;
  /** The viewer's own profile in this tree, marked "You" wherever it appears in the chart. */
  youId?: string | null;
  heightClass?: string;
  /**
   * Never open smaller than this scale: a big family first shows a legible part of the tree,
   * centred on the viewer ("You") or the starting person, instead of shrinking every name to a
   * speck. "Fit to screen" still shows everyone.
   */
  minOpenScale?: number;
  layoutKey?: string;
  /**
   * ADR-0040: the family control above a card: "show" their parents and siblings, "hide" a branch
   * already open, or null for none. The card's F key does the same.
   */
  familyControl?: (node: GraphNode) => "show" | "hide" | null;
  onFamilyToggle?: (nodeId: string) => void;
  /** The chart fills the screen, or no longer does: whatever stands beside it is covered. */
  onFullScreen?: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const family = !!givenLayout;
  const baseLayout: Layout = useMemo(() => givenLayout ?? layoutGraph(graph!, collapsed), [givenLayout, graph, collapsed]);
  const me = useMe();
  const helpId = useId();
  const storageKey = layoutKey && me.data?.id ? `vsh-layout:${me.data.id}:${layoutKey}:rows-v3` : null;
  const [loadedLayout, setLoadedLayout] = useState<string | null>(null);
  const [arranging, setArranging] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  // the reader has moved the view: later pages of a big family must not pull it back
  const touched = useRef(false);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [history, setHistory] = useState<typeof positions[]>([]);
  const [future, setFuture] = useState<typeof positions[]>([]);
  const move = useRef<{ id: string; x: number; y: number; startX: number; startY: number } | null>(null);
  const moved = useRef(false);
  useEffect(() => {
    setPositions({});
    setHistory([]);
    setFuture([]);
    setLoadedLayout(storageKey);
    if (!storageKey) return;
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
      if (raw && typeof raw === "object") {
        const valid = Object.fromEntries(Object.entries(raw).filter(([, p]) => p && typeof p.x === "number" && Number.isFinite(p.x) && p.x >= 0 && typeof p.y === "number" && Number.isFinite(p.y) && p.y >= 0));
        setPositions(valid);
      }
    } catch { /* Unavailable storage keeps automatic layout usable. */ }
  }, [storageKey]);
  const remember = () => { setHistory((items) => [...items.slice(-19), positions]); setFuture([]); };
  const persist = (next: typeof positions) => {
    setPositions(next);
    if (storageKey) try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Best effort private preference. */ }
  };
  const layout: Layout = useMemo(() => {
    if (family) return arrangeFamilyLayout(baseLayout, positions);
    const nodes = new Map([...baseLayout.nodes].map(([id, n]) => [id, positions[id] ? { ...n, ...positions[id] } : n]));
    return { ...baseLayout, nodes, width: Math.max(baseLayout.width, ...[...nodes.values()].map((n) => n.x + NODE_W)), height: Math.max(baseLayout.height, ...[...nodes.values()].map((n) => n.y + NODE_H)) };
  }, [baseLayout, positions, family]);
  const routes = useMemo(() => routeFamily(layout), [layout]);
  const movedPositions = (id: string, x: number, y: number) => family
    ? moveFamilyBlock(layout, positions, id, x)
    : { ...positions, [id]: { x, y } };
  const [size, setSize] = useState({ w: 800, h: 500 });
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [focusId, setFocusId] = useState<string>(layout.rootId);
  const zoomed = useTextZoom();
  /** `held`: begun on a card or a branch name, and not yet far enough to be more than a tap. */
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; held: boolean } | null>(null);
  // fingers on the chart; two of them pinch
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  // where a press on empty space began, and the last tap there: two in a row zoom in
  const press = useRef<{ x: number; y: number } | null>(null);
  const lastTap = useRef<{ x: number; y: number; at: number } | null>(null);
  // An export or a printout shows the whole chart, whatever part of it is on screen.
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const show = () => flushSync(() => setWhole(true));
    const hide = () => flushSync(() => setWhole(false));
    const onExport = (e: Event) => ((e as CustomEvent<boolean>).detail ? show() : hide());
    svg.addEventListener(EXPORT_EVENT, onExport);
    window.addEventListener("beforeprint", show);
    window.addEventListener("afterprint", hide);
    return () => {
      svg.removeEventListener(EXPORT_EVENT, onExport);
      window.removeEventListener("beforeprint", show);
      window.removeEventListener("afterprint", hide);
    };
  }, []);
  const nodeRefs = useRef(new Map<string, SVGGElement>());

  const lines = useMemo(() => familyLines(layout), [layout]);
  const unitRoutes = useMemo(() => routeFamilyUnits(layout, lines.units, routes.parents), [layout, lines, routes]);
  const drawWidth = Math.max(unitRoutes.width, ...[...lines.stray, ...unitRoutes.fallback].flatMap((e) => routes.parents.get(parentRouteKey(e))?.points.map((p) => p.x) ?? []), ...[...routes.unions.values(), ...routes.links.values()].flatMap((r) => r.points.map((p) => p.x)));
  /** Each person's recorded marriage years, so the year drawn above a ring is also in their name. */
  const marriedYears = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const c of layout.couples) {
      if (c.start_year == null) continue;
      for (const id of [c.a, c.b]) m.set(id, [...new Set([...(m.get(id) ?? []), c.start_year])]);
    }
    return m;
  }, [layout.couples]);
  const hangsFromParents = useMemo(() => new Set(lines.units.flatMap((u) => u.children.map((c) => c.id))), [lines]);

  const youNodeId = useMemo(
    () => (youId ? [...layout.nodes.values()].find((n) => n.node.person?.id === youId)?.node.id : undefined),
    [layout, youId],
  );

  const fit = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const w = el.clientWidth || 800;
    const h = el.clientHeight || 500;
    const pad = w < PHONE ? 16 : 32;
    // a whole family may need to go far smaller than a focused view before everyone fits
    const floor = 0.005;
    // the complete family leaves room above the top row for its group labels
    const top = family && (w >= PHONE || (layout.groups?.length ?? 0) > 1) ? 60 : 16;
    const k = Math.min(1.2, Math.max(floor, Math.min((w - pad) / (drawWidth + (w < PHONE ? 0 : pad)), (h - pad - (top - 16)) / (layout.height + pad))));
    const x = (w - drawWidth * k) / 2;
    const y = Math.max(top, (h - layout.height * k) / 2);
    if (w < PHONE) {
      // up, to the left or a little smaller where the round controls would lie on somebody
      const people = [...layout.nodes.values()];
      const c = controls(zoomed);
      const least = Math.min(k, PHONE_FIT * zoomed);
      for (let s = k; s >= least; s *= 0.97)
        for (const left of [(w - drawWidth * s) / 2, 8]) {
          const under = people.filter((n) => (n.x + NODE_W) * s + left > w - c.w).map((n) => (n.y + NODE_H) * s);
          const clear = h - c.h - Math.max(0, ...under);
          if (clear >= top || !under.length) return setView({ k: s, x: left, y: Math.max(top, Math.min((h - layout.height * s) / 2, under.length ? clear : Infinity)) });
        }
    }
    setView({ k, x, y });
  }, [drawWidth, layout, family, zoomed]);

  const fitted = useRef(false);
  /** The first view: fit everyone, or (when that would be illegible) a readable view around a focus. */
  const open = useCallback(() => {
    const el = containerRef.current;
    const w = el?.clientWidth || 800;
    const h = el?.clientHeight || 500;
    const pad = 32;
    const fitK = Math.min((w - pad) / (drawWidth + pad), (h - pad) / (layout.height + pad));
    const focus = layout.nodes.get(youNodeId ?? layout.rootId);
    fitted.current = true;
    if (!minOpenScale || !focus || (w >= PHONE && fitK >= minOpenScale * zoomed)) return fit();
    if (w < PHONE) {
      if (Math.min((w - 16) / drawWidth, (h - 32) / (layout.height + 16)) >= PHONE_FIT * zoomed) return fit();
      fitted.current = false;
      return setView(phoneView(layout, focus.node.id, w, h, minOpenScale * zoomed, zoomed));
    }
    fitted.current = false;
    const k = minOpenScale * zoomed;
    const x = w / 2 - (focus.x + NODE_W / 2) * k;
    // the starting person sits near the top (their descendants fill the view), unless the chart
    // also shows their ancestors above them (the User Family Tree); "You" sits centred
    const above = [...layout.nodes.values()].some((n) => n.y < focus.y);
    const y = youNodeId || above ? h / 2 - (focus.y + NODE_H / 2) * k : (family ? 84 : 64) - focus.y * k;
    setView({ k, x, y });
  }, [fit, layout, drawWidth, youNodeId, minOpenScale, zoomed, family]);

  const centreNode = (id: string) => {
    const node = layout.nodes.get(id);
    if (!node) return;
    touched.current = true;
    const k = Math.max(READABLE, view.k);
    setView({ k, x: (containerRef.current?.clientWidth || 800) / 2 - (node.x + NODE_W / 2) * k, y: (containerRef.current?.clientHeight || 500) / 2 - (node.y + NODE_H / 2) * k });
  };
  const openRef = useRef(open);
  openRef.current = open;
  const hasNodes = layout.nodes.size > 0;
  useEffect(() => {
    if (!family) openRef.current();
  }, [family, graph?.root_id, graph?.direction, baseLayout, loadedLayout]);
  // The complete family arrives in pages. Opening the view again on every page would throw the
  // reader around, so it opens once per family and afterwards the starting person is held still.
  useEffect(() => {
    if (!family || !hasNodes) return;
    touched.current = false;
    openRef.current();
  }, [family, viewKey, hasNodes]);
  // Folding a branch holds that branch's card still; otherwise the starting person is held.
  const held = useRef<string | null>(null);
  const toggle = (id: string) => {
    held.current = id;
    touched.current = true; // the branch stays under the finger: no new fit
    onToggleCollapse(id);
  };
  const toggleFamily = (id: string) => {
    held.current = id;
    touched.current = true; // the branch stays under the finger: no new fit
    onFamilyToggle?.(id);
  };
  const before = useRef(layout);
  const anchor = useRef<{ key?: string; id: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!family) return;
    const n = layout.nodes.get(layout.rootId);
    const prev = anchor.current;
    const fold = held.current ? { from: before.current.nodes.get(held.current), to: layout.nodes.get(held.current) } : null;
    held.current = null;
    before.current = layout;
    if (fold?.from && fold.to) {
      const { from, to } = fold;
      setView((v) => ({ ...v, x: v.x + (from.x - to.x) * v.k, y: v.y + (from.y - to.y) * v.k }));
      anchor.current = n ? { key: viewKey, id: layout.rootId, x: n.x, y: n.y } : null;
      return;
    }
    if (n && prev && prev.key === viewKey && prev.id === layout.rootId && (prev.x !== n.x || prev.y !== n.y)) {
      setView((v) => ({ ...v, x: v.x + (prev.x - n.x) * v.k, y: v.y + (prev.y - n.y) * v.k }));
    }
    anchor.current = n ? { key: viewKey, id: layout.rootId, x: n.x, y: n.y } : null;
  }, [family, layout, viewKey]);

  // Fitted views stay fitted while the rest of the family loads or the screen turns.
  useEffect(() => {
    if (hasNodes && fitted.current && !touched.current) openRef.current();
  }, [hasNodes, layout.width, layout.height, size]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth || 800, h: el.clientHeight || 500 });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const centreSeq = centreOn?.seq;
  const centreId = centreOn?.id;
  useEffect(() => {
    if (!centreId) return;
    const n = layout.nodes.get(centreId);
    const el = containerRef.current;
    if (!n || !el) return;
    touched.current = true;
    // the search sits above the chart: bring the chart up so the person found is really seen
    el.scrollIntoView?.({ block: "nearest" });
    setView((v) => {
      const k = Math.max(v.k, READABLE);
      return { k, x: el.clientWidth / 2 - (n.x + NODE_W / 2) * k, y: el.clientHeight / 2 - (n.y + NODE_H / 2) * k };
    });
    setFocusId(centreId);
    setPendingFocus(centreId);
    // only when asked again: a growing layout must not keep re-centring
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centreId, centreSeq]);

  // Draw only what is on screen once the family is large; the margin keeps keyboard neighbours mounted.
  const cull = !whole && layout.nodes.size > CULL_ABOVE;
  const small = layout.nodes.size <= SMALL_FAMILY;
  const phone = size.w > 0 && size.w < PHONE;
  const dotAt = small ? SMALL_DOT_SCALE : DOT_SCALE;
  const [fullAt, compactAt] = phone ? [PHONE_FULL * zoomed, PHONE_COMPACT * zoomed] : [FULL_SCALE * zoomed, small ? NAME_SCALE * zoomed : DOT_SCALE];
  const cardSize: CardSize = whole || view.k >= fullAt ? "full" : view.k >= compactAt ? "compact" : view.k >= dotAt ? "name" : "dot";
  // the controls on the cards keep a fingertip's room at every zoom; in steps, so zooming does not redraw every card
  const reach = Math.min(3, Math.ceil(4 / view.k) / 4);
  // the oldest row drawn is generation 1, as in the list and in the page's own count
  const oldest = useMemo(() => {
    if (layout.oldest) return layout.oldest;
    const top = new Map<number | undefined, number>();
    for (const { node } of layout.nodes.values()) {
      const c = (node as { component?: number }).component;
      top.set(c, Math.min(top.get(c) ?? Infinity, node.generation));
    }
    return top;
  }, [layout]);
  const detailed = cardSize !== "dot";
  const bounds = useMemo(() => {
    const mx = NODE_W * 2;
    const my = NODE_H * 3;
    return { x0: -view.x / view.k - mx, x1: (size.w - view.x) / view.k + mx, y0: -view.y / view.k - my, y1: (size.h - view.y) / view.k + my };
  }, [view, size]);
  const near = cull ? bounds : null; // unchanged while everyone is drawn, so moving the view redraws no card
  const onScreen = useCallback(
    (x: number, y: number, w = NODE_W, h = NODE_H) => !near || (x + w >= near.x0 && x <= near.x1 && y + h >= near.y0 && y <= near.y1),
    [near],
  );
  // Once the view rests, ask what the people in it are to the reader. The chart never waits for this.
  const [asked, setAsked] = useState<ReadonlySet<string>>(NOBODY);
  useEffect(() => {
    if (!youId || !detailed) return;
    const later = setTimeout(() => {
      const cx = (size.w / 2 - view.x) / view.k, cy = (size.h / 2 - view.y) / view.k;
      const seen = [...layout.nodes.values()]
        .filter((n) => n.node.person && !asked.has(n.node.id))
        .filter((n) => (n.x + NODE_W) * view.k + view.x > 0 && n.x * view.k + view.x < size.w && (n.y + NODE_H) * view.k + view.y > 0 && n.y * view.k + view.y < size.h)
        .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))
        .slice(0, ASK_AT_ONCE);
      if (seen.length) setAsked((prev) => new Set([...prev, ...seen.map((n) => n.node.id)]));
    }, 250);
    return () => clearTimeout(later);
  }, [youId, detailed, layout, view, size, asked]);
  /** Second in a couple: standing on the right of a partner, with none further right. */
  const onTheRight = useMemo(() => {
    const left = new Set<string>(), right = new Set<string>();
    for (const c of [...layout.couples, ...(layout.ties ?? [])]) {
      const [a, b] = [layout.nodes.get(c.a), layout.nodes.get(c.b)];
      if (!a || !b) continue;
      left.add(a.x < b.x ? c.a : c.b);
      right.add(a.x < b.x ? c.b : c.a);
    }
    return new Set([...right].filter((id) => !left.has(id)));
  }, [layout]);
  const shown = useMemo(
    () => [...layout.nodes.values()].filter((n) => n.node.id === focusId || onScreen(n.x, n.y)),
    [layout, onScreen, focusId],
  );
  // focus follows once the node is actually drawn (it may have been off screen a moment ago)
  useEffect(() => {
    if (!pendingFocus) return;
    const el = nodeRefs.current.get(pendingFocus);
    if (!el) return;
    el.focus();
    setPendingFocus(null);
  }, [pendingFocus, shown]);
  const spanOnScreen = (aId: string, bId: string, path?: FamilyRoute) => {
    if (path) {
      const xs = path.points.map((p) => p.x), ys = path.points.map((p) => p.y);
      return onScreen(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    }
    const a = layout.nodes.get(aId);
    const b = layout.nodes.get(bId);
    if (!a || !b) return false;
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return onScreen(x, y, Math.abs(a.x - b.x) + NODE_W, Math.abs(a.y - b.y) + NODE_H);
  };

  useEffect(() => {
    if (!layout.nodes.has(focusId)) setFocusId(layout.rootId);
  }, [layout, focusId]);

  /** Fit one person, everyone descended from them and those descendants' partners. */
  const fitBranch = (id: string) => {
    const el = containerRef.current;
    if (!el || !layout.nodes.has(id)) return;
    const branch = new Set([id]);
    for (const x of branch) for (const e of layout.edges) if (e.source === x) branch.add(e.target);
    for (const c of layout.couples) {
      if (branch.has(c.a)) branch.add(c.b);
      else if (branch.has(c.b)) branch.add(c.a);
    }
    const at = [...branch].flatMap((x) => layout.nodes.get(x) ?? []);
    const x0 = Math.min(...at.map((n) => n.x)), x1 = Math.max(...at.map((n) => n.x + NODE_W));
    const y0 = Math.min(...at.map((n) => n.y)), y1 = Math.max(...at.map((n) => n.y + NODE_H));
    const w = el.clientWidth || 800, h = el.clientHeight || 500;
    const k = Math.min(1.2, (w - 48) / (x1 - x0), (h - 80) / (y1 - y0));
    touched.current = true;
    setView({ k, x: (w - (x0 + x1) * k) / 2, y: (h - (y0 + y1) * k) / 2 });
  };

  const zoom = (factor: number, cx?: number, cy?: number) => {
    touched.current = true;
    setView((v) => {
      const k = Math.min(2.5, Math.max(Math.min(0.2, v.k), v.k * factor));
      const el = containerRef.current;
      const px = cx ?? (el ? el.clientWidth / 2 : 0);
      const py = cy ?? (el ? el.clientHeight / 2 : 0);
      return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
    });
  };

  const pan = (dx: number, dy: number) => {
    touched.current = true;
    setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };

  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return; // plain wheel scrolls the page; ctrl/⌘ + wheel zooms
    e.preventDefault();
    const rect = containerRef.current!.getBoundingClientRect();
    zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - rect.left, e.clientY - rect.top);
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === "touch") fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size < 2) moved.current = false;
    if (e.pointerType === "touch") {
      if (fingers.current.size === 2) {
        // both, so that a card scrolled out of the drawn part does not take its finger with it
        for (const id of fingers.current.keys()) (e.currentTarget as Element).setPointerCapture?.(id);
        drag.current = null;
        move.current = null;
        moved.current = true;
        press.current = null;
        return;
      }
    }
    const card = (e.target as Element).closest<SVGElement>("[data-node]");
    if (card && arranging) {
      if (!card.dataset.id || !storageKey) return;
      const n = layout.nodes.get(card.dataset.id);
      if (!n || !n.node.person) return;
      remember();
      moved.current = false;
      move.current = { id: card.dataset.id, x: n.x, y: n.y, startX: e.clientX, startY: e.clientY };
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      e.preventDefault();
      return;
    }
    if (e.pointerType === "mouse" && e.button > 0) return;
    // a press on a card may still be a tap: capturing it now would take the click away from the card
    const held = !!card || !!(e.target as Element).closest("[data-branch-names] g");
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, held };
    press.current = held ? null : { x: e.clientX, y: e.clientY };
    if (!held) (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    const from = fingers.current.get(e.pointerId);
    if (from) {
      const now = { x: e.clientX, y: e.clientY };
      const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
      fingers.current.set(e.pointerId, now);
      if (other && fingers.current.size === 2) {
        const box = containerRef.current!.getBoundingClientRect();
        const before = Math.hypot(from.x - other.x, from.y - other.y);
        const after = Math.hypot(now.x - other.x, now.y - other.y);
        if (before > 0) zoom(after / before, (now.x + other.x) / 2 - box.left, (now.y + other.y) / 2 - box.top);
        pan((now.x - from.x) / 2, (now.y - from.y) / 2);
        return;
      }
    }
    const card = move.current;
    if (card) {
      const dx = (e.clientX - card.startX) / view.k, dy = (e.clientY - card.startY) / view.k;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved.current = true;
      if (moved.current) setPositions(movedPositions(card.id, Math.max(0, Math.round((card.x + dx) / 16) * 16), Math.max(0, Math.round((card.y + dy) / 16) * 16)));
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (d.held) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_FROM) return;
      d.held = false;
      moved.current = true; // whatever click follows does not open the card
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    }
    touched.current = true;
    setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
  };
  const onPointerUp = (e: PointerEvent) => {
    fingers.current.delete(e.pointerId);
    drag.current = null;
    if (move.current) persist(positions);
    move.current = null;
    const from = press.current;
    press.current = null;
    if (e.type !== "pointerup" || !from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10) return;
    const last = lastTap.current;
    lastTap.current = { ...from, at: e.timeStamp };
    if (last && e.timeStamp - last.at < 350 && Math.hypot(from.x - last.x, from.y - last.y) < 30) {
      lastTap.current = null;
      const box = containerRef.current!.getBoundingClientRect();
      zoom(Math.max(1.8, READABLE / view.k), from.x - box.left, from.y - box.top);
    }
  };

  /** Keep the focused card in sight when moving with the keyboard, and large enough to read (audit item 34). */
  const ensureVisible = (id: string) => {
    touched.current = true;
    const n = layout.nodes.get(id);
    const el = containerRef.current;
    if (!n || !el) return;
    setView((v) => {
      if (v.k < READABLE) {
        const k = READABLE;
        return { k, x: (el.clientWidth || 800) / 2 - (n.x + NODE_W / 2) * k, y: (el.clientHeight || 500) / 2 - (n.y + NODE_H / 2) * k };
      }
      const sx = n.x * v.k + v.x;
      const sy = n.y * v.k + v.y;
      let { x, y } = v;
      if (sx < 8) x += 8 - sx;
      if (sx + NODE_W * v.k > el.clientWidth - 8) x -= sx + NODE_W * v.k - (el.clientWidth - 8);
      if (sy < 8) y += 8 - sy;
      if (sy + NODE_H * v.k > el.clientHeight - 8) y -= sy + NODE_H * v.k - (el.clientHeight - 8);
      return { ...v, x, y };
    });
  };

  const onNodeKey = (e: KeyboardEvent, id: string) => {
    const n = layout.nodes.get(id)!;
    if (arranging && e.altKey && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      if (family && (e.key === "ArrowUp" || e.key === "ArrowDown")) return;
      remember();
      const preferredX = family ? positions[id]?.x ?? n.x : n.x;
      persist(movedPositions(id, Math.max(0, preferredX + (e.key === "ArrowLeft" ? -16 : e.key === "ArrowRight" ? 16 : 0)), Math.max(0, n.y + (e.key === "ArrowUp" ? -16 : e.key === "ArrowDown" ? 16 : 0))));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (n.node.person) onOpen(n.node.person.id);
    } else if (e.key === " ") {
      e.preventDefault();
      const holder = n.children.length ? id : n.foldWith;
      if (holder) toggle(holder);
    } else if ((e.key === "f" || e.key === "F") && familyControl?.(n.node) && onFamilyToggle) {
      e.preventDefault();
      toggleFamily(id);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const target = neighbour(layout, id, e.key);
      if (target) {
        setFocusId(target);
        setPendingFocus(target); // it may not be drawn yet when only the visible part is rendered
        ensureVisible(target);
      }
    } else if (e.key === "Home") {
      e.preventDefault();
      setFocusId(layout.rootId);
      setPendingFocus(layout.rootId); // like the arrows: it may be off screen and not drawn yet
      ensureVisible(layout.rootId);
    }
  };

  const edgePath = (sourceId: string, targetId: string) => {
    const s = layout.nodes.get(sourceId)!;
    const tt = layout.nodes.get(targetId)!;
    // parent (source) → child (target); connect bottom of the upper box to top of the lower box
    const upper = s.y < tt.y ? s : tt;
    const lower = s.y < tt.y ? tt : s;
    const x1 = upper.x + NODE_W / 2;
    const y1 = upper.y + NODE_H;
    const x2 = lower.x + NODE_W / 2;
    const y2 = lower.y;
    if (s.y === tt.y) {
      // a contradictory record put parent and child on one row: an arc above, never a zero-length line
      const top = s.y - 18;
      return `M${s.x + NODE_W / 2},${s.y} C${s.x + NODE_W / 2},${top - 24} ${tt.x + NODE_W / 2},${top - 24} ${tt.x + NODE_W / 2},${tt.y}`;
    }
    const my = (y1 + y2) / 2;
    return `M${x1},${y1} V${my} H${x2} V${y2}`;
  };

  /* Full screen: the page behind stays still, Tab stays inside, Escape and Close leave. */
  const frame = useRef<HTMLDivElement>(null);
  const fullButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const setFull = (on: boolean) => {
    setFullScreen(on);
    onFullScreen?.(on);
  };
  const leave = useRef(() => {});
  leave.current = () => setFull(false);
  useEffect(() => {
    if (!fullScreen) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some((d) => d !== frame.current)) return; // a sheet is open on top
      if (e.key === "Escape") leave.current();
      if (e.key !== "Tab") return;
      const stops = [...frame.current!.querySelectorAll<HTMLElement | SVGElement>('button:not([disabled]), [tabindex="0"]')].filter((el) => el.getClientRects().length);
      const at = stops.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? at <= 0 : at === stops.length - 1) {
        e.preventDefault();
        stops[e.shiftKey ? stops.length - 1 : 0]?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const opener = fullButton;
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      requestAnimationFrame(() => opener.current?.focus());
    };
  }, [fullScreen]);

  /** The latest handlers behind one object that never changes, so a card is redrawn only when it changes. */
  const latest = useRef<CardActions>(null!);
  latest.current = {
    ref: () => {},
    focus: (id) => {
      setFocusId(id);
      const el = nodeRefs.current.get(id);
      if (view.k < READABLE && el && fromKeyboard(el)) ensureVisible(id);
    },
    key: onNodeKey,
    press: (id, personId) => {
      if (moved.current) {
        moved.current = false;
        return;
      }
      if (arranging) return;
      touched.current = true; // details opening beside the chart must not move it
      if (cardSize === "dot") centreNode(id); // nobody can choose a person they cannot read
      else if (personId) (onSelect ?? onOpen)(personId);
    },
    toggle,
    toggleFamily,
  };
  const act = useMemo<CardActions>(
    () => ({
      ref: (id, el) => {
        if (el) nodeRefs.current.set(id, el);
        else nodeRefs.current.delete(id);
      },
      focus: (id) => latest.current.focus(id),
      key: (e, id) => latest.current.key(e, id),
      press: (id, personId) => latest.current.press(id, personId),
      toggle: (id) => latest.current.toggle(id),
      toggleFamily: (id) => latest.current.toggleFamily(id),
    }),
    [],
  );
  // on a phone it would hide a card of a family small enough to follow without it
  const overflowing = view.k * drawWidth > size.w * 1.2 || view.k * layout.height > size.h * 1.2 || (family && layout.nodes.size > MINIMAP_ABOVE);
  const miniMap = overflowing && (size.w >= PHONE || layout.nodes.size > MINIMAP_PHONE_ABOVE);
  /** The corners under the controls, the small map and the Close button: no branch name goes there. */
  const corner = controls(zoomed);
  const covered = [
    { x: size.w - corner.w, y: size.h - corner.h, ...corner },
    ...(miniMap ? [{ x: 0, y: size.h - MAP_H - 12, w: MAP_W + 12, h: MAP_H + 12 }] : []),
    ...(fullScreen ? [{ x: size.w - 130, y: 0, w: 130, h: 60 }] : []),
  ];

  return (
    <div
      ref={frame}
      {...(fullScreen ? { role: "dialog", "aria-modal": true, "aria-label": t("treeView.chartLabel") } : {})}
      className={fullScreen ? "fixed inset-0 z-[45] flex flex-col bg-parchment p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]" : "relative"}
    >
      <div className={`relative ${fullScreen ? "min-h-0 flex-1" : ""}`}>
      <div
        ref={containerRef}
        className={`${fullScreen ? "h-full" : heightClass} print:h-auto! print:border-0 print:bg-none! select-none w-full cursor-grab touch-none overflow-hidden rounded-xl border border-stone-200 bg-[radial-gradient(circle,_#efe3cc_1px,_transparent_1px)] [background-size:18px_18px] active:cursor-grabbing`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <svg ref={svgRef} width="100%" height="100%" viewBox={whole ? `-24 -76 ${Math.max(drawWidth, KEY_WIDTH) + 48} ${layout.height + 108 + KEY_HEIGHT}` : undefined} role="group" aria-label={t("treeView.chartLabel")} aria-describedby={helpId}>
          <g transform={whole ? undefined : `translate(${view.x},${view.y}) scale(${view.k})`}>
            {(layout.groups?.length ?? 0) > 1 &&
              layout.groups!.filter((g) => onScreen(g.x - 16, g.y - 72, g.width + 32, g.height + 88)).map((g) => (
                <g key={`group-${g.index}`} aria-hidden>
                  <rect x={g.x - 16} y={g.y - 16} width={g.width + 32} height={g.height + 32} rx={16} fill="#fffdf8" fillOpacity={0.55} stroke="#c9b79c" strokeDasharray="2 5" />
                  {detailed && (
                    <text x={g.x - 8} y={g.y - 58} fontSize={cardSize === "full" ? 13 : 18} fontWeight={600} fill="#5c4b3b">
                      {t("treeView.groupLabel", { n: g.index + 1, count: g.people })}
                    </text>
                  )}
                </g>
              ))}
            {(layout.links ?? []).filter((l) => spanOnScreen(l.a, l.b, routes?.links.get(linkRouteKey(l)))).map((l) => {
              const a = layout.nodes.get(l.a)!;
              const b = layout.nodes.get(l.b)!;
              const x1 = a.x + NODE_W / 2;
              const x2 = b.x + NODE_W / 2;
              const lift = Math.min(a.y, b.y) - 16;
              return (
                <path key={`link-${linkRouteKey(l)}`} d={routes?.links.get(linkRouteKey(l))?.d ?? `M${x1},${a.y} C${x1},${lift} ${x2},${lift} ${x2},${b.y}`} fill="none" stroke="#7a6a55" strokeWidth={1.5} strokeDasharray={l.kind === "sibling" ? "1 4" : "1 7"} strokeLinecap="round" aria-hidden />
              );
            })}
            {[...lines.stray, ...unitRoutes.fallback].filter((e) => spanOnScreen(e.source, e.target, routes?.parents.get(parentRouteKey(e)))).map((e) => (
              <path key={parentRouteKey(e)} data-parent-edge data-source={e.source} data-target={e.target} d={routes?.parents.get(parentRouteKey(e))?.d ?? edgePath(e.source, e.target)} fill="none" stroke={lines.lineColour.get(e.target) ?? "#9c8667"} strokeWidth={1.5} strokeDasharray={lineageDash(e.lineage, e.type)} aria-hidden />
            ))}
            <Connectors layout={layout} lines={lines} routes={routes} unitRoutes={unitRoutes} detailed={detailed} onScreen={onScreen} yearSize={cardSize === "full" ? 10.5 : cardSize === "compact" ? 16 : 22} />
            {shown.map((n) => {
              const p = n.node.person;
              // both partners carry the fold control of the children they share
              const holder = n.children.length ? n : n.foldWith ? layout.nodes.get(n.foldWith) : undefined;
              return (
                <ChartCard
                  key={n.node.id}
                  node={n.node}
                  person={p}
                  x={n.x}
                  y={n.y}
                  size={cardSize}
                  reach={reach}
                  generation={n.node.generation - oldest.get((n.node as { component?: number }).component)! + 1}
                  act={act}
                  root={!layout.noRootHighlight && n.node.id === layout.rootId}
                  you={!!p && !!youId && p.id === youId}
                  selected={!!p && selectedId === p.id}
                  focusable={focusId === n.node.id}
                  marriedIn={lines.marriedIn.has(n.node.id) || (!!n.node.partner && !hangsFromParents.has(n.node.id)) /* not once their own parents are open */}
                  colour={lines.lineColour.get(n.node.id)}
                  role={hangsFromParents.has(n.node.id)}
                  married={marriedYears.get(n.node.id)}
                  family={(p && familyControl?.(n.node)) || null}
                  familyRight={onTheRight.has(n.node.id)}
                  foldId={holder?.node.id}
                  folded={!!holder?.collapsed}
                  foldTop={graph?.direction === "ancestors"}
                  hiddenBelow={n.collapsed ? n.hiddenDescendants : 0}
                  askRelation={asked.has(n.node.id)}
                  bare={whole}
                />
              );
            })}
            {whole && <LineKeyDrawing x={0} y={layout.height + 32} />}
          </g>
          {cardSize === "dot" && <BranchNames layout={layout} lines={lines} view={view} size={size} covered={covered} onGo={(id) => !moved.current && fitBranch(id)} />}
        </svg>
      </div>
      {!fullScreen &&
        // the edges scroll the page, so a finger is never caught inside the chart (audit item 10)
        ["left-0", "right-0"].map((side) => (
          <div
            key={side}
            data-scroll-edge
            aria-hidden
            className={`no-print absolute inset-y-0 ${side} hidden w-6 touch-pan-y pointer-coarse:block`}
            onClick={(e) => {
              moved.current = false; // this tap is not the end of an earlier drag
              const under = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el !== e.currentTarget && el.closest("[data-node]"));
              under?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: e.clientX, clientY: e.clientY }));
            }}
          />
        ))}
      {fullScreen && (
        <button ref={closeButton} type="button" onClick={() => setFull(false)} className={`${buttonClass("secondary")} absolute top-2 right-2 z-10 shadow-md`}>
          <X className="size-5" aria-hidden />
          {t("common.close")}
        </button>
      )}
      <div role="toolbar" aria-label={t("treeView.controls")} aria-orientation="vertical" className="no-print absolute right-2 bottom-2 z-10 flex flex-col divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-300 shadow-md">
        {(
          [
            ...(fullScreen ? [] : [["full", Expand, () => setFull(true)] as const]),
            ["fit", Scan, fit] as const,
            ["zoomIn", Plus, () => zoom(1.25)] as const,
            ["zoomOut", Minus, () => zoom(1 / 1.25)] as const,
          ]
        ).map(([key, Icon, onClick]) => {
          const name = t(key === "full" ? "chart.fullScreen" : `treeView.${key}`);
          return (
            <button key={key} ref={key === "full" ? fullButton : undefined} type="button" className={FLOAT} onClick={onClick} aria-label={name} title={name}>
              <Icon className="size-5" aria-hidden />
            </button>
          );
        })}
      </div>
      {miniMap && (
        <MiniMap
          layout={layout}
          width={drawWidth}
          view={view}
          size={size}
          onGo={(x, y) => {
            touched.current = true;
            setView((v) => ({ ...v, x: size.w / 2 - x * v.k, y: size.h / 2 - y * v.k }));
          }}
        />
      )}
      </div>
      <div hidden={fullScreen}>
        <div className="no-print mt-2 flex flex-wrap items-center gap-2 text-sm">
          <button type="button" className={TOOL} onClick={open}>
            <RotateCcw className="size-4" aria-hidden />
            {t("treeView.resetView")}
          </button>
          {youNodeId && (
            <button type="button" className={TOOL} onClick={() => centreNode(youNodeId)}>
              <LocateFixed className="size-4" aria-hidden />
              {t("everyday.centreMe")}
            </button>
          )}
          {selectedId && selectedId !== youId && layout.nodes.has(selectedId) && <button type="button" className={TOOL} onClick={() => centreNode(selectedId)}>{t("everyday.centreSelected")}</button>}
          {family && selectedId && layout.nodes.has(selectedId) && <button type="button" className={TOOL} onClick={() => fitBranch(selectedId)}>{t("treeView.zoomBranch")}</button>}
          {onExpandAll && collapsed.size > 0 && <button type="button" className={TOOL} onClick={onExpandAll}>{t("treeView.expandAll")}</button>}
          {storageKey && (
            <button type="button" className={TOOL} aria-pressed={arranging} onClick={() => setArranging(!arranging)}>
              <Move className="size-4" aria-hidden />
              {t("everyday.arrange")}
            </button>
          )}
          {storageKey && arranging && <>
            <button type="button" disabled={!history.length} className={TOOL} onClick={() => { const previous = history.at(-1); if (previous) { setFuture((f) => [...f, positions]); persist(previous); } setHistory((h) => h.slice(0, -1)); }}>{t("everyday.undoLayout")}</button>
            <button type="button" disabled={!future.length} className={TOOL} onClick={() => { const next = future.at(-1); if (next) { setHistory((h) => [...h, positions]); persist(next); setFuture((f) => f.slice(0, -1)); } }}>{t("everyday.redoLayout")}</button>
            <button type="button" className={TOOL} onClick={() => { remember(); persist({}); }}>{t("everyday.resetLayout")}</button>
            <p role="status" className="w-full text-ink-muted">{t(family ? "everyday.arrangeFamilyHint" : "everyday.arrangeHint")}</p>
          </>}
          {/* Moving the view without dragging (WCAG 2.5.7). A finger taps the small map instead. */}
          <span className="hidden gap-1 any-pointer-fine:inline-flex">
            {(
              [
                ["panLeft", ArrowLeft, 1, 0],
                ["panUp", ArrowUp, 0, 1],
                ["panDown", ArrowDown, 0, -1],
                ["panRight", ArrowRight, -1, 0],
              ] as const
            ).map(([key, Icon, dx, dy]) => (
              <button key={key} type="button" className={buttonClass("secondary", "sm", "px-2.5!")} onClick={() => pan(dx * PAN_STEP, dy * PAN_STEP)} aria-label={t(`treeView.${key}`)} title={t(`treeView.${key}`)}>
                <Icon className="size-4" aria-hidden />
              </button>
            ))}
          </span>
        </div>
        <LineKey parentsControl={!!familyControl} />
        <MoreKey helpId={helpId} help={t(family ? "treeView.keyboardHelpFamily" : "treeView.keyboardHelp")} />
      </div>
    </div>
  );
}

const NOBODY: ReadonlySet<string> = new Set();
/** Whether focus came from the keyboard: a tap on a card must not move the chart under the finger. */
function fromKeyboard(el: Element): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return false;
  }
}

/**
 * The first view of a family too large to show at once on a phone: the person with their husband or
 * wife, both whole, and around them as many whole cards as the screen can hold. Centring on the
 * person alone cut the partner off and could leave half of the chart empty.
 */
export function phoneView(layout: Layout, focusId: string, w: number, h: number, scale: number, zoomed = 1): { x: number; y: number; k: number } {
  const corner = controls(zoomed);
  const me = layout.nodes.get(focusId)!;
  // parents of the same child count as a pair too, where no marriage is recorded
  const partner = [...layout.couples, ...(layout.ties ?? [])]
    .flatMap((c) => (c.a === focusId ? [c.b] : c.b === focusId ? [c.a] : []))
    .flatMap((id) => layout.nodes.get(id) ?? [])
    .filter((n) => n.y === me.y)
    .sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0];
  const both = partner ? [me, partner] : [me];
  let x0 = Math.min(...both.map((n) => n.x)), x1 = Math.max(...both.map((n) => n.x + NODE_W));
  const widest = Math.min(scale, (w - 24) / (x1 - x0));
  if (widest < PHONE_FIT * zoomed) [x0, x1] = [me.x, me.x + NODE_W]; // partners far apart: the person alone
  const start = widest < PHONE_FIT * zoomed ? scale : widest;
  // where few people stand near them, a little further out, as long as the whole card can be read
  let best = look(start);
  const far = PHONE_COMPACT * zoomed;
  for (const k of [(scale + far) / 2, far]) if (best.seen < 4 && k < best.k) best = [best, look(k)].sort((a, b) => b.seen - a.seen)[0];
  return { x: best.x, y: best.y, k: best.k };

  function look(k: number) {
    const mid = { x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 - (me.y + NODE_H / 2) * k };
    const spare = { x: Math.max(0, (w - (x1 - x0) * k) / 2 - 12), y: Math.max(0, (h - NODE_H * k) / 2 - 28) };
    const around = [...layout.nodes.values()].filter((n) => Math.abs((n.x - me.x) * k) < w * 2 && Math.abs((n.y - me.y) * k) < h);
    let best = { ...mid, k, seen: -Infinity };
    for (let i = -6; i <= 6; i++)
      for (let j = -8; j <= 8; j++) {
        const x = mid.x + (spare.x * i) / 6, y = mid.y + (spare.y * j) / 8;
        // as near the middle as may be, and no large blank above the oldest or below the youngest
        const blank = Math.max(0, y - 40) + Math.max(0, h - 40 - (layout.height * k + y));
        let seen = -(Math.abs(i) / 6 + Math.abs(j) / 8) / 10 - (blank / h) * 4;
        for (const n of around) {
          const left = n.x * k + x, top = n.y * k + y, right = left + NODE_W * k, bottom = top + NODE_H * k;
          const covered = right > w - corner.w && bottom > h - corner.h;
          if (left >= 0 && right <= w && top >= 0 && bottom <= h) seen += covered ? (both.includes(n) ? -5 : 0) : 1;
        }
        if (seen > best.seen) best = { x, y, k, seen };
      }
    return best;
  }
}

/** Above this many people the small map of the whole family is always there. */
const MINIMAP_ABOVE = 40;
const MINIMAP_PHONE_ABOVE = 15;

/** The whole family in miniature with a frame around what is on screen; a tap moves there. Pointer only: search, the arrows and the keyboard do the same job. */
function MiniMap({ layout, width, view, size, onGo }: { layout: Layout; width: number; view: { x: number; y: number; k: number }; size: { w: number; h: number }; onGo: (x: number, y: number) => void }) {
  const cards = useMemo(() => [...layout.nodes.values()].map((n) => `M${n.x},${n.y}h${NODE_W}v${NODE_H}h${-NODE_W}z`).join(""), [layout]);
  const scale = Math.min(MAP_W / width, MAP_H / layout.height);
  return (
    <svg
      data-minimap
      aria-hidden
      width={Math.max(24, width * scale)}
      height={Math.max(44, layout.height * scale)}
      preserveAspectRatio="none"
      viewBox={`0 0 ${width} ${layout.height}`}
      className="no-print absolute bottom-2 left-2 z-10 max-sm:max-w-28 cursor-pointer overflow-hidden rounded border border-stone-400 bg-white/90 shadow"
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onGo(((e.clientX - box.left) / box.width) * width, ((e.clientY - box.top) / box.height) * layout.height);
      }}
    >
      <path d={cards} fill="#b08d6a" />
      <rect x={-view.x / view.k} y={-view.y / view.k} width={size.w / view.k} height={size.h / view.k} fill="#9a3412" fillOpacity={0.08} stroke="#9a3412" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
const MAP_W = 150;
const MAP_H = 90;
