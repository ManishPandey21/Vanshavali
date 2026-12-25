/**
 * The close family of one person as a chart (ADR-0048): who is on it, which recorded parent facts
 * and marriages join them, and the empty places an editor can fill. Positions and lines come from
 * the same engine as every other view (`layoutGraph`).
 */
import type { FamilyOut, GraphEdge, GraphNode, GraphOut, PersonSummary, RelatedPerson, SexAtBirth } from "../api/types";
import type { RelationKind } from "../pages/tree/person/AddRelativeDialog";
import { layoutGraph, type Layout } from "./treeLayout";

export type SlotLabel = "addFather" | "addMother" | "addSpouse" | "addChild" | "addSibling" | "addParentsOf" | "addMotherOf" | "addFatherOf";
export interface Slot {
  label: SlotLabel;
  relation: RelationKind;
  sex?: SexAtBirth;
  /** Whose relative it is, when not the centre person's. */
  anchor?: PersonSummary;
}
export interface CloseFamily {
  layout: Layout;
  /** Everyone shown, with how they are related to the person beside them (adoptive, step …). */
  people: Map<string, Pick<RelatedPerson, "person" | "relationship_type">>;
  slots: Map<string, Slot>;
}

export const isSlot = (id: string) => id.startsWith("slot:");

/**
 * Which empty places to draw: all of them, only the centre person's own parents, partner and child,
 * only their parents, or none. A phone takes the first that lets the whole family fit.
 */
export type Places = "all" | "own" | "parents" | "none";

export function closeFamily(f: FamilyOut, graphs: readonly (GraphOut | undefined)[], places: Places): CloseFamily {
  const known = graphs.filter((g): g is GraphOut => !!g?.nodes);
  const me = f.person;
  const people: CloseFamily["people"] = new Map();
  const slots: CloseFamily["slots"] = new Map();
  const rows = new Map<string, number>();
  const edges: GraphEdge[] = [];
  const unions: NonNullable<GraphOut["unions"]> = [];
  const put = (r: Pick<RelatedPerson, "person" | "relationship_type">, row: number, privateId: string) => {
    const id = r.person?.id ?? privateId;
    if (!people.has(id)) {
      people.set(id, r);
      rows.set(id, row);
    }
    return id;
  };
  const slot = (name: string, row: number, s: Slot) => {
    const id = `slot:${name}`;
    slots.set(id, s);
    rows.set(id, row);
    return id;
  };
  const hang = (parents: readonly string[], child: string, type: GraphEdge["type"] | null = null, lineage: GraphEdge["lineage"] = null) => {
    for (const source of parents) edges.push({ source, target: child, type: type ?? "biological_parent", lineage });
  };
  const pair = (a: string, b: string, type: string, start_year: number | null = null) => {
    if (!unions.some((u) => u.type === type && ((u.a === a && u.b === b) || (u.a === b && u.b === a)))) unions.push({ id: `${a}|${b}|${type}`, a, b, type: type as never, start_year });
  };
  /** The parent facts recorded for someone, from parents who are on the chart. */
  const facts = (child: string) => {
    const seen = new Map<string, GraphEdge>();
    for (const g of known) for (const e of g.edges) if (e.target === child && rows.has(e.source) && rows.get(e.source)! < rows.get(child)!) seen.set(JSON.stringify([e.source, e.type, e.lineage]), e);
    return [...seen.values()];
  };

  put({ person: me, relationship_type: null }, 0, "me");

  // parents, then a place for each missing father / mother
  const parents = f.parents.map((p, i) => {
    const id = put(p, -1, `private:parent-${i}`);
    hang([id], me.id, p.relationship_type, p.lineage ?? null);
    return id;
  });
  if (places !== "none" && f.parents.length < 2) {
    const has = (sex: SexAtBirth) => f.parents.some((p) => p.person?.sex_at_birth === sex);
    const missing = (["male", "female"] as const).filter((sex) => !has(sex)).slice(0, 2 - f.parents.length);
    for (const sex of missing) parents.push(slot(sex === "male" ? "1-father" : "2-mother", -1, { label: sex === "male" ? "addFather" : "addMother", relation: "parent", sex }));
    const empty = parents.filter((id) => slots.has(id));
    // beside the one who is recorded: the family's line starts at that parent, not at an empty place
    if (f.parents.length) pair(parents[0], empty[0], "spouse");
    else hang(empty, me.id);
  }

  // their parents
  const nodes = new Map(known.flatMap((g) => g.nodes.map((n) => [n.id, n] as const)));
  for (const p of f.parents) {
    if (!p.person || !nodes.has(p.person.id)) continue;
    const id = p.person.id;
    const above = [...new Map(known.flatMap((g) => g.edges).filter((e) => e.target === id && nodes.has(e.source) && (rows.get(e.source) ?? -2) === -2).map((e) => [JSON.stringify([e.source, e.type, e.lineage]), e])).values()];
    const ids = [...new Set(above.map((e) => e.source))];
    for (const g of ids) put({ person: nodes.get(g)!.hidden ? null : nodes.get(g)!.person, relationship_type: null }, -2, g);
    // a private person keeps the graph's own id, so their line is the recorded one
    for (const e of above) edges.push(e);
    if (places === "all" && ids.length < 2) {
      const male = ids.some((g) => nodes.get(g)?.person?.sex_at_birth === "male");
      const s = slot(`parents-of-${id}`, -2, { label: ids.length ? (male ? "addMotherOf" : "addFatherOf") : "addParentsOf", relation: "parent", anchor: p.person, ...(ids.length ? { sex: male ? "female" : "male" } : {}) });
      if (ids.length) pair(ids[0], s, "spouse");
      else hang([s], id);
    }
  }

  const shared = f.parents.length ? parents.filter((p) => !slots.has(p)) : parents;

  // brothers and sisters hang from the parents they are recorded with
  const links: { a: string; b: string; kind: string; type: string }[] = [];
  f.siblings.forEach((s, i) => {
    const id = put({ person: s.person, relationship_type: null }, 0, `private:sibling-${i}`);
    if (id === me.id) return;
    const recorded = s.person ? facts(id) : [];
    if (recorded.length) edges.push(...recorded);
    else if (s.kind === "explicit") links.push({ a: me.id, b: id, kind: "sibling", type: "sibling" });
    else hang(shared, id);
  });
  if (places === "all") hang(shared, slot("sibling", 0, { label: "addSibling", relation: "sibling" }));

  // partners and children
  const partners = f.unions.map((u, i) => {
    const id = put(u.partner, 0, `private:partner-${i}`);
    pair(me.id, id, u.relationship?.type ?? "spouse");
    return id;
  });
  const childOf = (c: RelatedPerson, of: string[], privateId: string) => {
    const id = put(c, 1, privateId);
    const recorded = c.person ? facts(id) : [];
    if (recorded.length) edges.push(...recorded);
    else hang(of, id, c.relationship_type, c.lineage ?? null);
  };
  f.unions.forEach((u, i) => (u.children ?? []).forEach((c, j) => childOf(c, [me.id, partners[i]], `private:child-${i}-${j}`)));
  (f.other_children ?? []).forEach((c, j) => childOf(c, [me.id], `private:child-${j}`));
  if (places === "all" || places === "own") {
    let partner = partners[0];
    if (!partner) pair(me.id, (partner = slot("spouse", 0, { label: "addSpouse", relation: "spouse" })), "spouse");
    // a further child joins the children already there; the first one hangs between the two
    const alone = !partners.length && (f.other_children ?? []).length > 0;
    hang(alone ? [me.id] : [me.id, partner], slot("child", 1, { label: "addChild", relation: "child" }));
  }

  // marriages recorded between two people on the chart, such as the parents'
  for (const g of known) for (const u of g.unions ?? []) if (rows.has(String(u.a)) && rows.has(String(u.b))) pair(String(u.a), String(u.b), String(u.type ?? "spouse"), u.start_year ?? null);

  const unique = [...new Map(edges.map((e) => [JSON.stringify([e.source, e.target, e.type, e.lineage ?? null]), e])).values()];
  const graph = {
    root_id: me.id,
    direction: "descendants",
    depth: 2,
    truncated: false,
    nodes: [...rows].map(([id, generation]): GraphNode => ({ id, generation, person: people.get(id)?.person ?? null, hidden: !people.get(id)?.person })),
    edges: unique,
    unions,
  } as GraphOut;
  const layout = layoutGraph(graph);
  // an empty place stands where that partner would, but no marriage is drawn to it
  const open = (c: { a: string; b: string }) => isSlot(c.a) || isSlot(c.b);
  const ties = [...(layout.ties ?? []), ...layout.couples.filter(open).map(({ a, b }) => ({ a, b }))];
  return { layout: { ...layout, links, ties, couples: layout.couples.filter((c) => !open(c)) }, people, slots };
}
