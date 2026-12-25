/**
 * Whose ancestors a family chart shows (ADR-0049). The chart is about one person's family: their
 * ancestors, everyone descended from those, and the partners of all of these with their children.
 * Someone who married in keeps their card, but their own parents' family stays closed until it is
 * opened from that card. Only recorded links are followed; nothing is removed from the family.
 */
import { components } from "./treeLayout";

/** Which of the starting person's own ancestors are followed. */
export type Side = "both" | "father" | "mother";
export const SIDES: readonly Side[] = ["both", "father", "mother"];

export interface FocusInput {
  nodes: readonly { id: string; person?: { sex_at_birth?: string | null } | null }[];
  edges: readonly { source: string; target: string }[];
  /** Recorded marriages. */
  pairs: readonly { a: string; b: string }[];
  /** Recorded brothers, sisters and other relatives without shared parents in the chart. */
  links?: readonly { a: string; b: string; kind: string }[];
}

/** How far to go from a person: a partner's own family is not followed. */
const IN_LAW = 1, DESCENDANT = 2, FAMILY = 3;

const push = (m: Map<string, string[]>, k: string, v: string) => {
  const list = m.get(k);
  if (list) list.push(v);
  else m.set(k, [v]);
};

/** `shown`: everyone on the chart; `closed`: who among them has a parents' family that is not. */
export function focusFamily(given: FocusInput, focus: string | null, opened: ReadonlySet<string> = new Set(), side: Side = "both"): { shown: Set<string>; closed: Set<string> } {
  const ids = new Set(given.nodes.map((n) => n.id));
  const sex = new Map(given.nodes.map((n) => [n.id, n.person?.sex_at_birth ?? null]));
  const parents = new Map<string, string[]>(), children = new Map<string, string[]>(), partners = new Map<string, string[]>();
  const siblings = new Map<string, string[]>(), others = new Map<string, string[]>();
  const known = (a: string, b: string) => a !== b && ids.has(a) && ids.has(b);
  for (const e of given.edges) {
    if (!known(e.source, e.target)) continue;
    push(parents, e.target, e.source);
    push(children, e.source, e.target);
  }
  const both = (m: Map<string, string[]>, l: { a: string; b: string }) => {
    if (!known(l.a, l.b)) return;
    push(m, l.a, l.b);
    push(m, l.b, l.a);
  };
  for (const p of given.pairs) both(partners, p);
  for (const l of given.links ?? []) both(l.kind === "sibling" ? siblings : others, l);
  const of = (m: Map<string, string[]>, id: string) => m.get(id) ?? [];

  const mode = new Map<string, number>();
  const spread = (start: string, sided: boolean) => {
    const queue: string[] = [];
    const reach = (id: string, how: number) => {
      const to = opened.has(id) ? FAMILY : how;
      if ((mode.get(id) ?? 0) >= to) return;
      mode.set(id, to);
      queue.push(id);
    };
    reach(start, FAMILY);
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i], how = mode.get(id)!;
      for (const p of of(parents, id)) {
        // the other side stays closed: that parent's card is shown, their family is not
        const away = sided && id === start && side !== "both" && !!sex.get(p) && sex.get(p) !== (side === "father" ? "male" : "female");
        if (how === FAMILY) reach(p, away ? IN_LAW : FAMILY);
        else if (how === DESCENDANT) reach(p, IN_LAW);
      }
      for (const c of of(children, id)) reach(c, DESCENDANT);
      for (const p of of(partners, id)) reach(p, IN_LAW);
      if (how > IN_LAW) {
        for (const s of of(siblings, id)) reach(s, DESCENDANT);
        for (const o of of(others, id)) reach(o, IN_LAW);
      }
    }
  };
  const groups = components([...ids], given.edges, [...given.pairs, ...(given.links ?? [])]);
  for (const group of groups) {
    if (focus && group.has(focus)) spread(focus, true);
    else spread(founder(group, parents, children), false);
  }

  const closed = new Set<string>();
  for (const id of mode.keys()) {
    if ([...of(parents, id), ...of(siblings, id), ...of(others, id)].some((p) => !mode.has(p))) closed.add(id);
  }
  return { shown: new Set(mode.keys()), closed };
}

/** A group nobody has chosen a person in is about the ancestor with the most descendants. */
function founder(group: ReadonlySet<string>, parents: ReadonlyMap<string, string[]>, children: ReadonlyMap<string, string[]>): string {
  let best = [...group][0], most = -1;
  for (const id of group) {
    if (parents.get(id)?.length) continue;
    const below = new Set([id]);
    for (const at of below) for (const c of children.get(at) ?? []) below.add(c);
    if (below.size > most) [best, most] = [id, below.size];
  }
  return best;
}

/** The families to open so that `target` is on the chart; null when no single one leads there. */
export function openTowards(given: FocusInput, focus: string | null, opened: ReadonlySet<string>, side: Side, target: string): ReadonlySet<string> | null {
  for (const id of focusFamily(given, focus, opened, side).closed) {
    const next = new Set([...opened, id]);
    if (focusFamily(given, focus, next, side).shown.has(target)) return next;
  }
  return null;
}
