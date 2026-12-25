import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FamilyOut, Lineage } from "../../api/types";
import { useFamily, useGraph, usePersonBranches } from "../../api/hooks/people";
import { useTreeCtx } from "../../lib/tree-context";
import { hasPerm, Perm } from "../../lib/permissions";
import { closeFamily, isSlot, type Places, type Slot } from "../../lib/closeFamily";
import { MARRIED_IN_STROKE, familyLines } from "../../lib/familyLines";
import { linkRouteKey, parentRouteKey, routeFamily, routeFamilyUnits } from "../../lib/familyRoutes";
import { NODE_H, NODE_W } from "../../lib/treeLayout";
import { AddRelativeDialog } from "../../pages/tree/person/AddRelativeDialog";
import { ErrorAlert, PageSkeleton } from "../ui/feedback";
import { firstName } from "../questions/wording";
import { AddSlot, FamilyCard, HiddenCard } from "./FamilyCards";
import { CoParentOffer, useCoParents } from "./CoParentOffer";
import { FamilyConnectors, lineageDash } from "./FamilyConnectors";
import { LineKey } from "./LineKey";

/**
 * On a phone the cards stand closer and get narrower, never shorter, so their words keep their size:
 * as narrow as this when the whole family then fits the screen (audit item 12)…
 */
const NARROWEST = 0.49;
/** …and this narrow when it cannot; it then scrolls sideways, the edges fading where there is more. */
const NARROW = 0.8;
const PAD = 8;

/** Everyone the family view shows, for the "N people" count. */
export function familyCount(f: FamilyOut): number {
  const kids = f.unions.flatMap((u) => u.children ?? []).concat(f.other_children ?? []);
  return 1 + f.parents.length + f.siblings.length + f.unions.length + kids.length;
}

/**
 * One person's immediate family, the way families describe it: grandparents and parents above, the
 * person among their brothers and sisters (eldest first) with their spouse beside them, and their
 * children below. It is drawn by the same engine as the larger charts (ADR-0048). Empty places
 * become "+ Add father / mother / spouse / child / sibling" slots for editors.
 * Every card selects that person for the side panel.
 */
export function FamilyView({
  focusId,
  lineage,
  selectedId,
  onSelect,
  onDrawn,
}: {
  /** The family is on the page (or could not be loaded): what stands below it will not move any more. */
  onDrawn?: () => void;
  focusId: string;
  lineage: Lineage[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const family = useFamily(treeId, focusId, lineage);
  // the recorded parent facts and marriages: two generations up, brothers and sisters, children
  const up = useGraph(treeId, focusId, "ancestors", 2, lineage);
  const down = useGraph(treeId, focusId, "descendants", 1, lineage);
  const [beside] = usePersonBranches(treeId, [focusId], lineage);
  const [adding, setAdding] = useState<Slot | null>(null);
  const [someoneElse, setSomeoneElse] = useState(false);
  const scroller = useRef<HTMLElement>(null);
  const [room, setRoom] = useState(0);
  const canEdit = hasPerm(tree, Perm.PERSON_WRITE) && hasPerm(tree, Perm.RELATIONSHIP_WRITE);
  const coParents = useCoParents(treeId, family.data, canEdit && adding?.relation === "spouse");
  // once asked, the question stays until it is answered: saving the marriage already takes the couple's
  // children out of the list it was made from, which must not open the long form instead
  const offered = useRef<typeof coParents.people>([]);
  if (adding?.relation !== "spouse") offered.current = [];
  else if (coParents.people.length) offered.current = coParents.people;
  const loading = family.isLoading || up.isLoading || down.isLoading || beside.isLoading;
  const narrow = room > 0 && room < 640;
  // empty places give way before people do: a phone draws as many as let everyone fit (audit item 12)
  const places = useMemo<Places>(() => {
    if (!canEdit) return "none";
    if (!narrow || !family.data) return "all";
    const fit = (["all", "own", "parents", "none"] as const).find((p) => closeFamily(family.data!, [up.data, beside.data, down.data], p).layout.width * NARROWEST <= room);
    return fit ?? "own";
  }, [canEdit, narrow, room, family.data, up.data, beside.data, down.data]);
  const chart = useMemo(() => {
    if (loading || !family.data) return null;
    const close = closeFamily(family.data, [up.data, beside.data, down.data], places);
    const lines = familyLines(close.layout);
    const routes = routeFamily(close.layout);
    const unitRoutes = routeFamilyUnits(close.layout, lines.units, routes.parents);
    return { ...close, lines, routes, unitRoutes, hanging: new Set(lines.units.flatMap((u) => u.children.map((c) => c.id))) };
  }, [loading, family.data, up.data, beside.data, down.data, places]);

  const drawn = !!chart;
  // before the first paint, so that the cards do not jump once the width is known
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setRoom(el.clientWidth - PAD * 2);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawn]);
  const fits = chart && room > 0 ? room / chart.unitRoutes.width : 1;
  const scale = Math.min(1, fits >= NARROWEST ? fits : NARROW);
  const [more, setMore] = useState({ left: false, right: false });
  const look = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const left = el.scrollLeft > 16, right = el.scrollLeft + el.clientWidth < (chart?.unitRoutes.width ?? 0) * scale - 16;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  }, [chart, scale]);
  // Wide families scroll sideways: centre the whole family, or the person if that would hide them.
  useEffect(() => {
    const el = scroller.current;
    const card = chart?.layout.nodes.get(focusId);
    if (!el || !card || !chart) return;
    // from the layout's own numbers: a card's box on the page may still be on its way to its new size
    const middle = Math.max(0, (chart.unitRoutes.width * scale + PAD * 2 - el.clientWidth) / 2);
    const left = PAD + card.x * scale - middle, right = left + NODE_W * scale;
    // …and clear of the faded edges
    el.scrollLeft = left < 48 || right > el.clientWidth - 48 ? middle + (left + right - el.clientWidth) / 2 : middle;
    look();
  }, [chart, focusId, scale, room, look]);

  useEffect(() => {
    if (!loading) onDrawn?.();
  }, [loading, onDrawn]);

  if (loading) return <PageSkeleton kind="chart" />;
  if (family.error || !family.data || !chart) return <ErrorAlert error={family.error} />;
  const f = family.data;
  const me = f.person;
  const { layout, lines, routes, unitRoutes, people, slots, hanging } = chart;
  const width = unitRoutes.width;
  const cards = [...layout.nodes.values()].sort((a, b) => a.y - b.y || a.x - b.x);

  return (
    <>
    <div className="relative">
    <section ref={scroller} onScroll={look} aria-label={t("treeView.family.label", { name: me.display_name })} className="overflow-x-auto rounded-xl border border-stone-200 bg-[radial-gradient(circle,_#efe3cc_1px,_transparent_1px)] [background-size:18px_18px] px-2 py-8">
      <div className="mx-auto" style={{ width: width * scale, height: layout.height }}>
        <div className="relative h-full">
          <svg width={width * scale} height={layout.height} className="pointer-events-none absolute inset-0 overflow-visible" aria-hidden>
            <g transform={scale === 1 ? undefined : `scale(${scale},1)`} className={scale === 1 ? undefined : "[&>*>*>path]:[vector-effect:non-scaling-stroke] [&>path]:[vector-effect:non-scaling-stroke]"}>
            {[...lines.stray, ...unitRoutes.fallback].map((e) => (
              <path key={parentRouteKey(e)} d={routes.parents.get(parentRouteKey(e))?.d} fill="none" stroke={lines.lineColour.get(e.target) ?? "#9c8667"} strokeWidth={1.5} strokeDasharray={lineageDash(e.lineage, e.type)} />
            ))}
            {(layout.links ?? []).map((l) => (
              <path key={linkRouteKey(l)} d={routes.links.get(linkRouteKey(l))?.d} fill="none" stroke="#7a6a55" strokeWidth={1.5} strokeDasharray="1 4" strokeLinecap="round" />
            ))}
            <FamilyConnectors layout={layout} lines={lines} routes={routes} unitRoutes={unitRoutes} placeholder={isSlot} squeeze={scale} />
            </g>
          </svg>
          {/* nobody is drawn before the width is known: they would be drawn twice, in two places */}
          {(room === 0 ? [] : cards).map(({ node, x, y }) => {
            const slot = slots.get(node.id);
            const r = people.get(node.id);
            const sex = r?.person?.sex_at_birth;
            const role = r?.person && hanging.has(node.id) ? t(`treeView.childRole.${sex === "male" || sex === "female" ? sex : "other"}`) : null;
            return (
              <div key={node.id} className="absolute" style={{ left: x * scale, top: y, width: NODE_W * scale, height: NODE_H }}>
                {role && (
                  <span aria-hidden data-role className="absolute -top-6 left-1/2 h-[18px] min-w-12 -translate-x-1/2 rounded-full border bg-white px-2.5 text-center text-[14px] leading-[16px] font-semibold text-ink-muted" style={{ borderColor: lines.lineColour.get(node.id) ?? MARRIED_IN_STROKE }}>
                    {role}
                  </span>
                )}
                {slot ? (
                  <AddSlot width={NODE_W * scale} label={t(`treeView.family.${slot.label}`, { name: slot.anchor ? firstName(slot.anchor.display_name) : "" })} onClick={() => { setSomeoneElse(false); setAdding(slot); }} />
                ) : r?.person ? (
                  <FamilyCard width={NODE_W * scale} family={lines.lineColour.get(node.id)} marriedIn={lines.marriedIn.has(node.id)} person={r.person} relType={r.relationship_type} focus={r.person.id === me.id} selected={selectedId === r.person.id} onSelect={onSelect} />
                ) : (
                  <HiddenCard />
                )}
              </div>
            );
          })}
        </div>
      </div>
      {adding?.relation === "spouse" && offered.current.length > 0 && !someoneElse ? (
        <CoParentOffer person={adding.anchor ?? me} others={offered.current} onClose={() => setAdding(null)} onSomeoneElse={() => setSomeoneElse(true)} onAdded={() => onSelect(me.id)} />
      ) : adding && !coParents.loading && (
        <AddRelativeDialog
          anchor={adding.anchor ?? me}
          relation={adding.relation}
          unions={adding.anchor ? [] : f.unions}
          initialSex={adding.sex}
          onClose={() => setAdding(null)}
          onAdded={(p) => onSelect(p.id)}
        />
      )}
    </section>
    {(["left", "right"] as const).map(
      (side) => more[side] && <div key={side} data-more={side} aria-hidden className={`no-print pointer-events-none absolute inset-y-px w-14 ${side === "left" ? "left-px rounded-l-xl bg-linear-to-r" : "right-px rounded-r-xl bg-linear-to-l"} from-parchment to-transparent`} />,
    )}
    </div>
    {canEdit && places !== "all" && <p className="no-print mt-3 text-sm text-ink-muted">{t("chart.addHint")}</p>}
    <LineKey />
    </>
  );
}
