import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FamilyOut, Lineage } from "../../api/types";
import { useFamily, useGraph, usePersonBranches } from "../../api/hooks/people";
import { useTreeCtx } from "../../lib/tree-context";
import { hasPerm, Perm } from "../../lib/permissions";
import { closeFamily, isSlot, type Slot } from "../../lib/closeFamily";
import { NEUTRAL_SEX_COLOUR, SEX_COLOUR, familyLines } from "../../lib/familyLines";
import { linkRouteKey, parentRouteKey, routeFamily, routeFamilyUnits } from "../../lib/familyRoutes";
import { NODE_H, NODE_W } from "../../lib/treeLayout";
import { AddRelativeDialog } from "../../pages/tree/person/AddRelativeDialog";
import { ErrorAlert, Spinner } from "../ui/feedback";
import { firstName } from "../questions/wording";
import { AddSlot, FamilyCard, HiddenCard } from "./FamilyCards";
import { CoParentOffer, useCoParents } from "./CoParentOffer";
import { FamilyConnectors, lineageDash } from "./FamilyConnectors";
import { LineKey } from "./LineKey";

/** On a narrow screen the chart shrinks this far to fit; beyond that it scrolls sideways. */
const MIN_SCALE = 0.85;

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
}: {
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
  const loading = family.isLoading || up.isLoading || down.isLoading || beside.isLoading;
  const chart = useMemo(() => {
    if (loading || !family.data) return null;
    const close = closeFamily(family.data, [up.data, beside.data, down.data], canEdit);
    const lines = familyLines(close.layout);
    const routes = routeFamily(close.layout);
    const unitRoutes = routeFamilyUnits(close.layout, lines.units, routes.parents);
    return { ...close, lines, routes, unitRoutes, hanging: new Set(lines.units.flatMap((u) => u.children.map((c) => c.id))) };
  }, [loading, family.data, up.data, beside.data, down.data, canEdit]);

  const drawn = !!chart;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setRoom(el.clientWidth - 32);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawn]);
  const scale = chart && room > 0 ? Math.min(1, Math.max(MIN_SCALE, room / chart.unitRoutes.width)) : 1;
  // Wide families scroll sideways: centre the whole family, or the person if that would hide them.
  useEffect(() => {
    const el = scroller.current;
    const card = el?.querySelector<HTMLElement>("[data-focus]");
    if (!el || !card) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    const box = el.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    if (c.left < box.left || c.right > box.right) el.scrollLeft += c.left - box.left + c.width / 2 - el.clientWidth / 2;
  }, [chart, focusId, scale]);

  if (loading) return <Spinner />;
  if (family.error || !family.data || !chart) return <ErrorAlert error={family.error} />;
  const f = family.data;
  const me = f.person;
  const { layout, lines, routes, unitRoutes, people, slots, hanging } = chart;
  const width = unitRoutes.width;
  const cards = [...layout.nodes.values()].sort((a, b) => a.y - b.y || a.x - b.x);

  return (
    <>
    <section ref={scroller} aria-label={t("treeView.family.label", { name: me.display_name })} className="overflow-x-auto rounded-xl border border-stone-200 bg-[radial-gradient(circle,_#efe3cc_1px,_transparent_1px)] [background-size:18px_18px] px-4 py-8">
      <div className="mx-auto" style={{ width: width * scale, height: layout.height * scale }}>
        <div className="relative origin-top-left" style={{ width, height: layout.height, transform: scale === 1 ? undefined : `scale(${scale})` }}>
          <svg width={width} height={layout.height} className="pointer-events-none absolute inset-0 overflow-visible" aria-hidden>
            {[...lines.stray, ...unitRoutes.fallback].map((e) => (
              <path key={parentRouteKey(e)} d={routes.parents.get(parentRouteKey(e))?.d} fill="none" stroke={lines.lineColour.get(e.target) ?? "#9c8667"} strokeWidth={1.5} strokeDasharray={lineageDash(e.lineage, e.type)} />
            ))}
            {(layout.links ?? []).map((l) => (
              <path key={linkRouteKey(l)} d={routes.links.get(linkRouteKey(l))?.d} fill="none" stroke="#7a6a55" strokeWidth={1.5} strokeDasharray="1 4" strokeLinecap="round" />
            ))}
            <FamilyConnectors layout={layout} lines={lines} routes={routes} unitRoutes={unitRoutes} placeholder={isSlot} />
          </svg>
          {cards.map(({ node, x, y }) => {
            const slot = slots.get(node.id);
            const r = people.get(node.id);
            const sex = r?.person?.sex_at_birth;
            const role = r?.person && hanging.has(node.id) ? t(`treeView.childRole.${sex === "male" || sex === "female" ? sex : "other"}`) : null;
            const colour = (sex && SEX_COLOUR[sex]) || NEUTRAL_SEX_COLOUR;
            return (
              <div key={node.id} className="absolute" style={{ left: x, top: y, width: NODE_W, height: NODE_H }}>
                {role && (
                  <span aria-hidden data-role className="absolute -top-6 left-1/2 h-[18px] min-w-12 -translate-x-1/2 rounded-full border bg-white px-2.5 text-center text-xs leading-4 font-semibold" style={{ borderColor: colour, color: colour }}>
                    {role}
                  </span>
                )}
                {slot ? (
                  <AddSlot label={t(`treeView.family.${slot.label}`, { name: slot.anchor ? firstName(slot.anchor.display_name) : "" })} onClick={() => { setSomeoneElse(false); setAdding(slot); }} />
                ) : r?.person ? (
                  <FamilyCard family={lines.lineColour.get(node.id)} marriedIn={lines.marriedIn.has(node.id)} person={r.person} relType={r.relationship_type} focus={r.person.id === me.id} selected={selectedId === r.person.id} onSelect={onSelect} />
                ) : (
                  <HiddenCard />
                )}
              </div>
            );
          })}
        </div>
      </div>
      {adding?.relation === "spouse" && coParents.people.length > 0 && !someoneElse ? (
        <CoParentOffer person={adding.anchor ?? me} others={coParents.people} onClose={() => setAdding(null)} onSomeoneElse={() => setSomeoneElse(true)} onAdded={() => onSelect(me.id)} />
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
    <LineKey />
    </>
  );
}
