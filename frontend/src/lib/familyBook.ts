import type { GraphOut, PersonSummary } from "../api/types";

export interface BookEntry {
  person: PersonSummary;
  parents: string[];
  partners: string[];
  children: string[];
}
export interface BookChapter {
  generation: number;
  entries: BookEntry[];
}

/**
 * The family book's chapters, oldest generation first, from the whole-family graph the reader may
 * see. People they may not see are left out altogether, also as someone's parent or child.
 */
export function familyBook(graph: GraphOut): BookChapter[] {
  const nodes = new Map(graph.nodes.filter((n) => n.person && !n.hidden).map((n) => [n.id, n]));
  const links = () => new Map<string, Set<string>>();
  const [parents, children, partners] = [links(), links(), links()];
  const add = (m: Map<string, Set<string>>, a: string, b: string) => {
    if (nodes.has(a) && nodes.has(b)) m.set(a, (m.get(a) ?? new Set()).add(b));
  };
  for (const e of graph.edges) {
    const [a, b] = [nodes.get(e.source), nodes.get(e.target)];
    if (!a || !b) continue;
    if (a.generation === b.generation) {
      add(partners, e.source, e.target);
      add(partners, e.target, e.source);
    } else {
      add(parents, e.target, e.source);
      add(children, e.source, e.target);
    }
  }
  for (const u of graph.unions ?? []) {
    add(partners, u.a, u.b);
    add(partners, u.b, u.a);
  }
  const names = (m: Map<string, Set<string>>, id: string) => [...(m.get(id) ?? [])].map((x) => nodes.get(x)!.person!.display_name);
  // the oldest generation comes first whichever way the server counts from the root
  const up = graph.edges.find((e) => nodes.get(e.source) && nodes.get(e.target) && nodes.get(e.source)!.generation !== nodes.get(e.target)!.generation);
  const olderIsSmaller = !up || nodes.get(up.source)!.generation < nodes.get(up.target)!.generation;
  const byGeneration = new Map<number, BookEntry[]>();
  for (const n of nodes.values()) {
    const entry = { person: n.person!, parents: names(parents, n.id), partners: names(partners, n.id), children: names(children, n.id) };
    byGeneration.set(n.generation, [...(byGeneration.get(n.generation) ?? []), entry]);
  }
  const year = (p: PersonSummary) => (p.profile_status === "deceased" ? (p.birth_year ?? 9999) : 9999);
  return [...byGeneration.entries()]
    .sort(([a], [b]) => (olderIsSmaller ? a - b : b - a))
    .map(([, entries], i) => ({ generation: i + 1, entries: entries.sort((a, b) => year(a.person) - year(b.person) || a.person.display_name.localeCompare(b.person.display_name)) }));
}
