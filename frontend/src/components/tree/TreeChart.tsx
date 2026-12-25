import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import { useTranslation } from "react-i18next";
import { CircleHelp, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Maximize, Minus, Plus, RotateCcw } from "lucide-react";
import type { GraphNode, GraphOut } from "../../api/types";
import { NODE_H, NODE_W, layoutGraph, neighbour, type Layout } from "../../lib/treeLayout";
import { useMe } from "../../api/hooks/auth";
import { useThumbnail } from "../../api/hooks/home";
import { useOptionalTreeId } from "../../lib/tree-context";
import { lifespan } from "../../lib/dates";
import { arrangeFamilyLayout, moveFamilyBlock } from "../../lib/familyArrangement";
import { routeFamily, routeFamilyUnits, parentRouteKey, unionRouteKey, linkRouteKey, type FamilyRoute } from "../../lib/familyRoutes";
import { MARRIED_IN_STROKE, NEUTRAL_SEX_COLOUR, SEX_COLOUR, familyLines, canJoinCouple } from "../../lib/familyLines";

const PAN_STEP = 120;
const TOOL_ICON = "grid min-h-10 min-w-10 place-items-center rounded-md border border-stone-300 bg-white hover:bg-parchment-deep pointer-coarse:min-h-11 pointer-coarse:min-w-11";
const TOOL_TEXT = "inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 min-h-10 text-sm hover:bg-parchment-deep pointer-coarse:min-h-11";
/** Above this many people only what is on screen is drawn (the layout still holds everyone). */
const CULL_ABOVE = 250;
/** Below this zoom a card is a plain box: names are illegible anyway and 10,000 labels are slow. */
const DETAIL_SCALE = 0.3;
/** A ring is drawn between partners only where there is room for it (not in the compact grid). */
const RING_MIN_GAP = 30;
const SEX_MARK: Record<string, string> = { male: "♂", female: "♀" };

function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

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
  youId,
  heightClass = "h-[max(300px,calc(100dvh-25rem))]",
  minOpenScale,
  layoutKey,
  familyControl,
  onFamilyToggle,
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
}) {
  const { t } = useTranslation();
  const family = !!givenLayout;
  const baseLayout: Layout = useMemo(() => givenLayout ?? layoutGraph(graph!, collapsed), [givenLayout, graph, collapsed]);
  const me = useMe();
  const helpId = useId();
  const storageKey = layoutKey && me.data?.id ? `vsh-layout:${me.data.id}:${layoutKey}${family ? ":rows-v2" : ""}` : null;
  const [loadedLayout, setLoadedLayout] = useState<string | null>(null);
  const [arranging, setArranging] = useState(false);
  const [legend, setLegend] = useState(false);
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
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  // fingers on the chart; two of them pinch
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const nodeRefs = useRef(new Map<string, SVGGElement>());

  const lines = useMemo(() => familyLines(layout), [layout]);
  const unitRoutes = useMemo(() => routeFamilyUnits(layout, lines.units, routes.parents), [layout, lines, routes]);
  const drawWidth = Math.max(unitRoutes.width, ...[...lines.stray, ...unitRoutes.fallback].flatMap((e) => routes.parents.get(parentRouteKey(e))?.points.map((p) => p.x) ?? []));
  /** Each person's recorded marriage years, so the year drawn above a ring is also in their name. */
  const marriedYears = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const c of layout.couples) {
      if (c.start_year == null) continue;
      for (const id of [c.a, c.b]) m.set(id, [...new Set([...(m.get(id) ?? []), c.start_year])]);
    }
    return m;
  }, [layout.couples]);
  const coupleDetails = useMemo(() => {
    const m = new Map<string, { primary: string; years: number[] }>();
    for (const c of layout.couples) {
      const pair = JSON.stringify([c.a, c.b].sort());
      const entry = m.get(pair) ?? { primary: unionRouteKey(c), years: [] };
      if (unionRouteKey(c) < entry.primary) entry.primary = unionRouteKey(c);
      if (c.start_year != null && !entry.years.includes(c.start_year)) entry.years.push(c.start_year);
      entry.years.sort((a, b) => a - b);
      m.set(pair, entry);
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
    const pad = 32;
    // a whole family may need to go far smaller than a focused view before everyone fits
    const floor = 0.005;
    // the complete family leaves room above the top row for its group labels
    const top = family ? 60 : 16;
    const k = Math.min(1.2, Math.max(floor, Math.min((w - pad) / (drawWidth + pad), (h - pad - (top - 16)) / (layout.height + pad))));
    setView({ k, x: (w - drawWidth * k) / 2, y: Math.max(top, (h - layout.height * k) / 2) });
  }, [drawWidth, layout.height, family]);


  /** The first view: fit everyone, or (when that would be illegible) a readable view around a focus. */
  const open = useCallback(() => {
    const el = containerRef.current;
    const w = el?.clientWidth || 800;
    const h = el?.clientHeight || 500;
    const pad = 32;
    const fitK = Math.min((w - pad) / (drawWidth + pad), (h - pad) / (layout.height + pad));
    const focus = layout.nodes.get(youNodeId ?? layout.rootId);
    if (!minOpenScale || fitK >= minOpenScale || !focus) return fit();
    const k = minOpenScale;
    const x = w / 2 - (focus.x + NODE_W / 2) * k;
    // the starting person sits near the top (their descendants fill the view), unless the chart
    // also shows their ancestors above them (the User Family Tree); "You" sits centred
    const above = [...layout.nodes.values()].some((n) => n.y < focus.y);
    const y = youNodeId || above ? h / 2 - (focus.y + NODE_H / 2) * k : (family ? 84 : 64) - focus.y * k;
    setView({ k, x, y });
  }, [fit, layout, drawWidth, youNodeId, minOpenScale, family]);

  const centreNode = (id: string) => {
    const node = layout.nodes.get(id);
    if (!node) return;
    touched.current = true;
    const k = Math.max(0.6, view.k);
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
  const anchor = useRef<{ key?: string; id: string; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!family) return;
    const n = layout.nodes.get(layout.rootId);
    const prev = anchor.current;
    if (n && prev && prev.key === viewKey && prev.id === layout.rootId && (prev.x !== n.x || prev.y !== n.y)) {
      setView((v) => ({ ...v, x: v.x + (prev.x - n.x) * v.k, y: v.y + (prev.y - n.y) * v.k }));
    }
    anchor.current = n ? { key: viewKey, id: layout.rootId, x: n.x, y: n.y } : null;
  }, [family, layout, viewKey]);

  // Fitted views stay fitted while the rest of the family loads or the screen turns.
  useEffect(() => {
    if (family && hasNodes && !minOpenScale && !touched.current) openRef.current();
  }, [family, hasNodes, minOpenScale, layout.width, layout.height, size]);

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
      const k = Math.max(v.k, 0.8);
      return { k, x: el.clientWidth / 2 - (n.x + NODE_W / 2) * k, y: el.clientHeight / 2 - (n.y + NODE_H / 2) * k };
    });
    setFocusId(centreId);
    setPendingFocus(centreId);
    // only when asked again: a growing layout must not keep re-centring
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centreId, centreSeq]);

  // Draw only what is on screen once the family is large; the margin keeps keyboard neighbours mounted.
  const cull = layout.nodes.size > CULL_ABOVE;
  // only the complete family simplifies its cards; the focused chart keeps names at every zoom
  const detailed = !family || view.k >= DETAIL_SCALE;
  const bounds = useMemo(() => {
    const mx = NODE_W * 2;
    const my = NODE_H * 3;
    return { x0: -view.x / view.k - mx, x1: (size.w - view.x) / view.k + mx, y0: -view.y / view.k - my, y1: (size.h - view.y) / view.k + my };
  }, [view, size]);
  const onScreen = useCallback(
    (x: number, y: number, w = NODE_W, h = NODE_H) => !cull || (x + w >= bounds.x0 && x <= bounds.x1 && y + h >= bounds.y0 && y <= bounds.y1),
    [cull, bounds],
  );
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
    if (e.pointerType === "touch") {
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.current.size === 1) moved.current = false;
      if (fingers.current.size === 2) {
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
        drag.current = null;
        move.current = null;
        moved.current = true;
        return;
      }
    }
    const card = (e.target as Element).closest<SVGElement>("[data-node]");
    if (card) {
      if (!arranging || !card.dataset.id || !storageKey) return;
      const n = layout.nodes.get(card.dataset.id);
      if (!n || !n.node.person) return;
      remember();
      moved.current = false;
      move.current = { id: card.dataset.id, x: n.x, y: n.y, startX: e.clientX, startY: e.clientY };
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      e.preventDefault();
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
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
    touched.current = true;
    setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
  };
  const onPointerUp = (e: PointerEvent) => {
    fingers.current.delete(e.pointerId);
    drag.current = null;
    if (move.current) persist(positions);
    move.current = null;
  };

  /** Keep the focused node visible when moving with the keyboard. */
  const ensureVisible = (id: string) => {
    touched.current = true;
    const n = layout.nodes.get(id);
    const el = containerRef.current;
    if (!n || !el) return;
    setView((v) => {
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
      if (n.children.length) onToggleCollapse(id);
    } else if ((e.key === "f" || e.key === "F") && familyControl?.(n.node) && onFamilyToggle) {
      e.preventDefault();
      onFamilyToggle(id);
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

  const lineageDash = (lineage?: string | null, type?: string) =>
    type === "adoptive_parent" || lineage === "legal" ? "6 4" : type === "step_parent" || lineage === "social" ? "2 4" : lineage === "ritual" ? "8 3 2 3" : undefined;

  return (
    <div className="relative">
      {/* The controls sit in their own row above the chart, never on top of people's cards. */}
      <div role="toolbar" aria-label={t("treeView.controls")} className="mb-2 flex flex-wrap items-center justify-end gap-1">
        <button type="button" className={TOOL_TEXT} onClick={fit} title={t("treeView.fit")}>
          <Maximize className="size-4" aria-hidden />
          {t("treeView.fit")}
        </button>
        {family && (
          <button type="button" className={TOOL_TEXT} onClick={open} title={t("treeView.resetView")}>

            <RotateCcw className="size-4" aria-hidden />
            {t("treeView.resetView")}
          </button>
        )}
        <button type="button" className={TOOL_ICON} onClick={() => zoom(1.2)} aria-label={t("treeView.zoomIn")} title={t("treeView.zoomIn")}>
          <Plus className="size-4" aria-hidden />
        </button>
        <button type="button" className={TOOL_ICON} onClick={() => zoom(1 / 1.2)} aria-label={t("treeView.zoomOut")} title={t("treeView.zoomOut")}>
          <Minus className="size-4" aria-hidden />
        </button>
        {/* Single-pointer alternative to drag-panning (WCAG 2.5.7 Dragging Movements). */}
        {(
          [
            ["panLeft", ArrowLeft, 1, 0],
            ["panUp", ArrowUp, 0, 1],
            ["panDown", ArrowDown, 0, -1],
            ["panRight", ArrowRight, -1, 0],
          ] as const
        ).map(([key, Icon, dx, dy]) => (
          <button key={key} type="button" className={TOOL_ICON} onClick={() => pan(dx * PAN_STEP, dy * PAN_STEP)} aria-label={t(`treeView.${key}`)} title={t(`treeView.${key}`)}>
            <Icon className="size-4" aria-hidden />
          </button>
        ))}
      </div>
      <div className="relative">
      <div
        ref={containerRef}
        className={`${heightClass} select-none w-full cursor-grab touch-none overflow-hidden rounded-xl border border-stone-200 bg-[radial-gradient(circle,_#efe3cc_1px,_transparent_1px)] [background-size:18px_18px] active:cursor-grabbing`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <svg ref={svgRef} width="100%" height="100%" role="group" aria-label={t("treeView.chartLabel")} aria-describedby={helpId}>
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {(layout.groups?.length ?? 0) > 1 &&
              layout.groups!.filter((g) => onScreen(g.x - 16, g.y - 72, g.width + 32, g.height + 88)).map((g) => (
                <g key={`group-${g.index}`} aria-hidden>
                  <rect x={g.x - 16} y={g.y - 16} width={g.width + 32} height={g.height + 32} rx={16} fill="#fffdf8" fillOpacity={0.55} stroke="#c9b79c" strokeDasharray="2 5" />
                  {detailed && (
                    <text x={g.x - 8} y={g.y - 58} fontSize={13} fontWeight={600} fill="#5c4b3b">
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
            {unitRoutes.paths.map(({ key, unit, trunk, bar, drops, hops }) => {
              const points = [...trunk.points, ...bar.points, ...drops.flatMap((d) => d.route.points)];
              if (!onScreen(Math.min(...points.map((p) => p.x)), Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.x)) - Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.y)) - Math.min(...points.map((p) => p.y)))) return null;
              return (
                <g key={key} data-unit={unit.key} fill="none" stroke={unit.colour} strokeWidth={2} aria-hidden>
                  <path d={trunk.d} />
                  <path data-bar d={bar.d} data-hops={hops.length || undefined} />
                  {drops.map(({ child, route }) => <path key={child.id} d={route.d} strokeDasharray={lineageDash(child.edges[0].lineage, child.edges[0].type)} />)}

                </g>
              );
            })}
            {layout.couples.filter((c) => spanOnScreen(c.a, c.b, routes?.unions.get(unionRouteKey(c)))).map((c) => {
              const a = layout.nodes.get(c.a)!;
              const b = layout.nodes.get(c.b)!;
              const left = a.x < b.x ? a : b;
              const right = a.x < b.x ? b : a;
              const y = left.y + NODE_H / 2;
              const divorced = c.type === "divorced_spouse" || c.type === "separated_spouse";
              const path = family ? routes.unions.get(unionRouteKey(c)) : undefined;
              if (a.y !== b.y && !path) {
                const y2 = right.y + NODE_H / 2;
                const mx = (left.x + NODE_W + right.x) / 2;
                return <path key={unionRouteKey(c)} d={`M${left.x + NODE_W},${y} C${mx},${y} ${mx},${y2} ${right.x},${y2}`} fill="none" stroke="#b4441c" strokeWidth={2} strokeDasharray={divorced ? "4 3" : undefined} aria-hidden />;
              }
              const mx = (left.x + NODE_W + right.x) / 2;
              const details = coupleDetails.get(JSON.stringify([c.a, c.b].sort()))!;
              const primary = details.primary === unionRouteKey(c);
              const hasRing = primary && canJoinCouple(layout, c.a, c.b);
              return (
                <g key={unionRouteKey(c)} data-couple aria-hidden>
                  {path ? <>
                    <path d={path.d} fill="none" stroke="#b4441c" strokeWidth={4.5} strokeDasharray={divorced ? "4 3" : undefined} />
                    <path d={path.d} fill="none" stroke="#fffdf8" strokeWidth={1.5} strokeDasharray={divorced ? "4 3" : undefined} />
                  </> : <>
                  <line x1={left.x + NODE_W} y1={y - 2.5} x2={right.x} y2={y - 2.5} stroke="#b4441c" strokeWidth={1.75} strokeDasharray={divorced ? "4 3" : undefined} />
                  <line x1={left.x + NODE_W} y1={y + 2.5} x2={right.x} y2={y + 2.5} stroke="#b4441c" strokeWidth={1.75} strokeDasharray={divorced ? "4 3" : undefined} />
                  </>}
                  {details.years.length > 0 && detailed && hasRing && right.x - left.x - NODE_W >= RING_MIN_GAP && (
                    <text data-married x={mx} y={details.years.length > 1 ? left.y - 8 : y - 17} fontSize={10.5} textAnchor="middle" fill="#7c2d12">
                      {t("treeView.marriedYear", { year: details.years.join(", ") })}
                    </text>
                  )}
                  {hasRing && right.x - left.x - NODE_W >= RING_MIN_GAP && (
                    // the marriage ring: two linked circles; the couple's children hang from it
                    <g data-ring transform={`translate(${mx},${y})`} fill="none" stroke="#b4441c" strokeWidth={1.6} strokeDasharray={divorced ? "3 2" : undefined}>
                      <circle r={11} fill="#fff" strokeWidth={2} />
                      <circle cx={-3.2} r={4.6} />
                      <circle cx={3.2} r={4.6} />
                    </g>
                  )}
                </g>
              );
            })}
            {shown.map((n) => {
              const p = n.node.person;
              const hidden = !p;
              const photo = detailed ? p?.portrait_document_id : null;
              const textX = photo ? 52 : 14;
              const isRoot = !layout.noRootHighlight && n.node.id === layout.rootId;
              const isYou = !!p && !!youId && p.id === youId;
              const years = p ? lifespan(p, t) ?? "" : "";
              // Everything the box shows visually (status bar, minor, lock) is also in the accessible name.
              const extras = p
                ? [
                    p.sex_at_birth && p.sex_at_birth !== "unknown" ? t(`enum.sex.${p.sex_at_birth}`) : null,
                    p.profile_status !== "unknown" ? t(`enum.profileStatus.${p.profile_status}`) : null,
                    p.is_minor ? t("person.badge.minor") : null,
                    p.is_protected ? t("person.badge.protected") : null,
                    p.birth_surname ? t("treeView.nee", { surname: p.birth_surname }) : null,
                    ...(marriedYears.get(n.node.id) ?? []).map((year) => t("treeView.marriedInYear", { year })),
                  ].filter(Boolean)
                : [];
              const sex = p?.sex_at_birth ?? null;
              const sexColour = (sex && SEX_COLOUR[sex]) || NEUTRAL_SEX_COLOUR;
              const marriedIn = lines.marriedIn.has(n.node.id) || !!n.node.partner;
              const role = p && detailed && hangsFromParents.has(n.node.id) ? t(`treeView.childRole.${sex === "male" || sex === "female" ? sex : "other"}`) : null;
              const roleW = role ? Math.max(48, role.length * 7 + 20) : 0;
              const label =
                (p
                  ? t("treeView.nodeLabel", { name: p.display_name, years: years || t("treeView.datesUnknown"), generation: n.node.generation })
                  : t("treeView.hiddenNodeLabel", { generation: n.node.generation })) +
                (n.node.partner ? ` ${t("treeView.partnerNode")}.` : "") +
                (extras.length ? ` ${extras.join(", ")}.` : "") +
                (isYou ? ` ${t("treeView.youLabel")}.` : "");
              const fam = p ? familyControl?.(n.node) ?? null : null;
              const famText = fam && p ? t(fam === "show" ? "treeView.branch.show" : "treeView.branch.hide", { name: p.display_name }) : "";
              const fullLabel = fam ? `${label} ${t(fam === "show" ? "treeView.branch.keyShow" : "treeView.branch.keyHide")}` : label;
              return (
                <g
                  key={n.node.id}
                  data-node
                  data-id={n.node.id}
                  ref={(el) => {
                    if (el) nodeRefs.current.set(n.node.id, el);
                    else nodeRefs.current.delete(n.node.id);
                  }}
                  transform={`translate(${n.x},${n.y})`}
                  tabIndex={focusId === n.node.id ? 0 : -1}
                  role="button"
                  aria-label={fullLabel}
                  aria-expanded={n.children.length ? !n.collapsed : undefined}
                  className="cursor-pointer outline-none [&:focus-visible>rect:first-child]:stroke-[3px] [&:focus-visible>rect:first-child]:stroke-kumkum-700"
                  onFocus={() => setFocusId(n.node.id)}
                  onKeyDown={(e) => onNodeKey(e, n.node.id)}
                  onClick={() => { if (moved.current) { moved.current = false; return; } if (p && !arranging) (onSelect ?? onOpen)(p.id); }}
                >
                  <rect
                    width={NODE_W}
                    height={NODE_H}
                    rx={10}
                    fill={hidden ? "#f5f5f4" : isRoot ? "#fdf3ee" : marriedIn ? "#fffaf0" : "#ffffff"}
                    stroke={
                      p && selectedId === p.id ? "#d99a0b" : isRoot ? "#9a3412" : hidden ? "#8a7f78" : marriedIn ? MARRIED_IN_STROKE : (lines.lineColour.get(n.node.id) ?? MARRIED_IN_STROKE) /* all ≥ 3:1 on white (1.4.11) */
                    }
                    strokeWidth={p && selectedId === p.id ? 3 : isRoot ? 2 : marriedIn ? 1 : 1.5}
                    strokeDasharray={hidden ? "4 3" : undefined}
                  />
                  {/* Side bar: its shape is the status (WCAG 1.4.1) — solid = living, broken = deceased,
                      outline = unknown — and its colour the sex, which the ♂ / ♀ mark also shows.
                      Explained in the legend under the chart. */}
                  {p && p.profile_status === "living" && <rect width={5} height={NODE_H - 16} x={0} y={8} rx={2} fill={sexColour} />}
                  {p && p.profile_status === "deceased" && (
                    <line x1={2.5} y1={8} x2={2.5} y2={NODE_H - 8} stroke={sexColour} strokeWidth={5} strokeDasharray="6 4" />
                  )}
                  {p && p.profile_status !== "living" && p.profile_status !== "deceased" && (
                    <rect width={4} height={NODE_H - 17} x={0.5} y={8.5} rx={2} fill="none" stroke={sexColour} />
                  )}
                  {photo && <NodePhoto documentId={photo} />}
                  {role && (
                    // "Son" / "Daughter" on the line down from the parents (ADR-0037)
                    <g data-role transform={`translate(${NODE_W / 2 - roleW / 2},-24)`} aria-hidden>
                      <rect width={roleW} height={18} rx={9} fill="#fff" stroke={sexColour} />
                      <text x={roleW / 2} y={13} fontSize={11} fontWeight={600} textAnchor="middle" fill={sexColour}>
                        {role}
                      </text>
                    </g>
                  )}
                  {detailed && (
                    <text x={textX} y={26} fontSize={14} fontWeight={600} fill={hidden ? "#57534e" : "#231a12"} fontStyle={hidden ? "italic" : undefined}>
                      {p ? truncate(p.display_name, photo ? 17 : 22) : t("person.privatePerson")}
                    </text>
                  )}
                  {isYou && (
                    <g transform={`translate(${NODE_W - 44},-10)`} aria-hidden>
                      <rect width={40} height={20} rx={10} fill="#9a3412" />
                      <text x={20} y={14} fontSize={11} fontWeight={700} textAnchor="middle" fill="#fff">
                        {t("treeView.you")}
                      </text>
                    </g>
                  )}
                  {p && detailed && (
                    <text x={textX} y={46} fontSize={12} fill="#5c4b3b">
                      {sex && SEX_MARK[sex] && (
                        <tspan fill={sexColour} fontWeight={700}>
                          {`${SEX_MARK[sex]} `}
                        </tspan>
                      )}
                      {years || t("treeView.datesUnknown")}
                      {p.is_minor ? ` · ${t("person.badge.minor")}` : ""}
                      {p.is_protected ? " · 🔒" : ""}
                    </text>
                  )}
                  {p?.birth_surname && detailed && !(n.collapsed && n.hiddenDescendants > 0) && (
                    // "née …": the surname of the recorded birth name (ADR-0037), in the birth family's colour
                    <text data-nee x={textX} y={61} fontSize={10.5} fontStyle="italic" fill={marriedIn ? "#6b5d4d" : (lines.lineColour.get(n.node.id) ?? "#6b5d4d")}>
                      {t("treeView.nee", { surname: truncate(p.birth_surname, photo ? 16 : 22) })}
                    </text>
                  )}
                  {n.collapsed && n.hiddenDescendants > 0 && (
                    <text x={textX} y={61} fontSize={10} fill="#9a3412">
                      {t("treeView.collapsedCount", { count: n.hiddenDescendants })}
                    </text>
                  )}
                  {fam && (
                    // the family control (ADR-0040): two small linked boxes for "their parents", above the card
                    <g
                      data-family={fam}
                      transform="translate(12,-17)"
                      onClick={(e) => {
                        e.stopPropagation();
                        onFamilyToggle?.(n.node.id);
                      }}
                      aria-hidden
                      className="cursor-pointer"
                    >
                      <title>{famText}</title>
                      {/* 44 × 24 pointer target (WCAG 2.5.8) around a small glyph */}
                      <rect x={-4} y={-6} width={48} height={24} fill="transparent" />
                      <line x1={20} y1={6} x2={20} y2={17} stroke="#7c6a58" strokeWidth={1.5} />
                      <line x1={11} y1={6} x2={29} y2={6} stroke="#7c6a58" strokeWidth={1.5} />
                      <rect x={0} y={0} width={16} height={11} rx={4} fill={fam === "hide" ? "#7c2d12" : "#a8a29e"} />
                      <rect x={24} y={0} width={16} height={11} rx={4} fill={fam === "hide" ? "#7c2d12" : "#a8a29e"} />
                    </g>
                  )}
                  {n.children.length > 0 && (
                    <g
                      transform={`translate(${NODE_W - 28},${graph?.direction === "ancestors" ? 4 : NODE_H - 28})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCollapse(n.node.id);
                      }}
                      aria-hidden
                    >
                      {/* 24 × 24: minimum pointer target inside the node's own target (WCAG 2.5.8). */}
                      <rect width={24} height={24} rx={12} fill="#fbe3d6" stroke="#b4441c" />
                      <text x={12} y={17} fontSize={15} textAnchor="middle" fill="#7c2d12">
                        {n.collapsed ? "+" : "−"}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      {family && (view.k * drawWidth > size.w * 1.2 || view.k * layout.height > size.h * 1.2 || layout.nodes.size > MINIMAP_ABOVE) && (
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
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span>{t("everyday.panHint")}</span>
        <button type="button" className="rounded border border-stone-300 px-3 py-2" onClick={open}>{t("everyday.centreUser")}</button>
        {youNodeId && <button type="button" className="rounded border border-stone-300 px-3 py-2" onClick={() => centreNode(youNodeId)}>{t("everyday.centreMe")}</button>}
        {selectedId && layout.nodes.has(selectedId) && <button type="button" className="rounded border border-stone-300 px-3 py-2" onClick={() => centreNode(selectedId)}>{t("everyday.centreSelected")}</button>}
        {family && selectedId && layout.nodes.has(selectedId) && <button type="button" className="rounded border border-stone-300 px-3 py-2" onClick={() => fitBranch(selectedId)}>{t("treeView.zoomBranch")}</button>}
        {storageKey && <>
          <button type="button" className="rounded border border-stone-300 px-3 py-2" aria-pressed={arranging} onClick={() => setArranging(!arranging)}>{t("everyday.arrange")}</button>
          {arranging && <>
            <button type="button" disabled={!history.length} className="rounded border px-3 py-2 disabled:opacity-40" onClick={() => { const previous = history.at(-1); if (previous) { setFuture((f) => [...f, positions]); persist(previous); } setHistory((h) => h.slice(0, -1)); }}>{t("everyday.undoLayout")}</button>
            <button type="button" disabled={!future.length} className="rounded border px-3 py-2 disabled:opacity-40" onClick={() => { const next = future.at(-1); if (next) { setHistory((h) => [...h, positions]); persist(next); setFuture((f) => f.slice(0, -1)); } }}>{t("everyday.redoLayout")}</button>
            <button type="button" className="rounded border px-3 py-2" onClick={() => { remember(); persist({}); }}>{t("everyday.resetLayout")}</button>
            <p role="status" className="w-full text-ink-muted">{t(family ? "everyday.arrangeFamilyHint" : "everyday.arrangeHint")}</p>
          </>}
        </>}
      </div>
      <button type="button" aria-expanded={legend} onClick={() => setLegend(!legend)} className="mt-2 inline-flex min-h-11 items-center gap-2 text-base text-kumkum-800 underline underline-offset-4">
        <CircleHelp className="size-5" aria-hidden />
        {t("treeView.legendToggle")}
      </button>
      <div hidden={!legend} className="space-y-2 text-sm text-ink-muted">
        <p>{t("treeView.statusLegend")}</p>
        <p>{t("treeView.connectorLegend")}</p>
        <p>{t(family ? "treeView.full.legend" : "treeView.legend")}</p>
        <p id={helpId}>{t(family ? "treeView.keyboardHelpFamily" : "treeView.keyboardHelp")}</p>
      </div>
    </div>
  );
}

/** Above this many people the small map of the whole family is always there. */
const MINIMAP_ABOVE = 40;

/** Their photo inside the card (UX audit B3); nothing when the reader may not open it. */
function NodePhoto({ documentId }: { documentId: string }) {
  const treeId = useOptionalTreeId();
  const thumb = useThumbnail(treeId ?? "", treeId ? documentId : null);
  const clip = useId();
  if (!thumb.data) return <circle cx={29} cy={34} r={16} fill="#efe6d8" aria-hidden />;
  return (
    <g aria-hidden>
      <clipPath id={clip}>
        <circle cx={29} cy={34} r={16} />
      </clipPath>
      <image href={thumb.data} x={13} y={18} width={32} height={32} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clip})`} />
    </g>
  );
}

/** The whole family in miniature with a frame around what is on screen; a tap moves there. Pointer only: search, the arrows and the keyboard do the same job. */
function MiniMap({ layout, width, view, size, onGo }: { layout: Layout; width: number; view: { x: number; y: number; k: number }; size: { w: number; h: number }; onGo: (x: number, y: number) => void }) {
  const cards = useMemo(() => [...layout.nodes.values()].map((n) => `M${n.x},${n.y}h${NODE_W}v${NODE_H}h${-NODE_W}z`).join(""), [layout]);
  const scale = Math.min(MAP_W / width, MAP_H / layout.height);
  const stroke = 1.5 / scale;
  return (
    <svg
      data-minimap
      aria-hidden
      width={Math.max(24, width * scale)}
      height={Math.max(16, layout.height * scale)}
      viewBox={`0 0 ${width} ${layout.height}`}
      className="absolute right-2 bottom-2 cursor-pointer overflow-hidden rounded border border-stone-400 bg-white/90 shadow"
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onGo(((e.clientX - box.left) / box.width) * width, ((e.clientY - box.top) / box.height) * layout.height);
      }}
    >
      <path d={cards} fill="#b08d6a" />
      <rect x={-view.x / view.k} y={-view.y / view.k} width={size.w / view.k} height={size.h / view.k} fill="#9a3412" fillOpacity={0.08} stroke="#9a3412" strokeWidth={stroke} />
    </svg>
  );
}
const MAP_W = 150;
const MAP_H = 90;
