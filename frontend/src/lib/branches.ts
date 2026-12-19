/**
 * Expanding the User Family Tree branch by branch (ADR-0040).
 *
 * A branch (`/people/{id}/branch`) is one person's parents, those parents' children and everyone's
 * partners, with generations relative to that person. Opened branches are merged into the family
 * graph here: by person id, re-based on the person's row, with each branch's private placeholders
 * renamed so two responses can never collide. Nothing is inferred: every node, edge and union is
 * one the server returned.
 */
import type { GraphOut } from "../api/types";

export interface OpenedBranch {
  anchor: string;
  graph: GraphOut;
}

export interface Merged {
  graph: GraphOut;
  /** Opened branches whose person is no longer on the chart (a branch above them was hidden). */
  orphaned: string[];
  /** How many people each branch added that were not already shown. */
  added: Map<string, number>;
}

const isPlaceholder = (id: string) => id.startsWith("hidden-");

export function mergeBranches(base: GraphOut, opened: readonly OpenedBranch[]): Merged {
  const nodes = new Map(base.nodes.map((n) => [n.id, n]));
  const edges = new Map(base.edges.map((e) => [`${e.source}>${e.target}>${e.type}`, e]));
  const unions = new Map((base.unions ?? []).map((u) => [u.id, u]));
  const orphaned: string[] = [];
  const added = new Map<string, number>();
  for (const { anchor, graph } of opened) {
    const at = nodes.get(anchor);
    if (!at) {
      orphaned.push(anchor);
      continue;
    }
    const offset = at.generation - (graph.nodes.find((n) => n.id === anchor)?.generation ?? 0);
    const rename = (id: string) => (isPlaceholder(id) ? `b:${anchor}:${id}` : id);
    let count = 0;
    for (const n of graph.nodes) {
      const id = rename(n.id);
      if (nodes.has(id)) continue;
      nodes.set(id, { ...n, id, generation: n.generation + offset });
      if (n.person) count += 1;
    }
    added.set(anchor, count);
    for (const e of graph.edges) {
      const edge = { ...e, source: rename(e.source), target: rename(e.target) };
      const key = `${edge.source}>${edge.target}>${edge.type}`;
      if (!edges.has(key)) edges.set(key, edge);
    }
    for (const u of graph.unions ?? []) if (!unions.has(u.id)) unions.set(u.id, u);
  }
  return {
    graph: { ...base, nodes: [...nodes.values()], edges: [...edges.values()], unions: [...unions.values()] },
    orphaned,
    added,
  };
}
