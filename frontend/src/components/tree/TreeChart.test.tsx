import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { FamilyGraphNode, GraphOut } from "../../api/types";
import { layoutFamily } from "../../lib/familyLayout";
import { jsonResponse, renderWithProviders } from "../../test/utils";
import { NODE_H, NODE_W } from "../../lib/treeLayout";
import { familyLines } from "../../lib/familyLines";
import { BranchNames } from "./BranchNames";
import { TreeChart, phoneView } from "./TreeChart";

const person = (id: string, generation: number, sex: "male" | "female"): FamilyGraphNode => ({
  id,
  generation,
  component: 0,
  person: { id, display_name: id, profile_status: "living", sex_at_birth: sex },
});
const parent = (source: string, target: string) => ({ source, target, type: "biological_parent" as const, lineage: "biological" as const });

const layout = layoutFamily({
  nodes: [person("Suresh", 0, "male"), person("Kamala", 0, "female"), person("Hari", 0, "male"), person("Savitri", 0, "female"), person("Ramesh", 1, "male"), person("Sunita", 1, "female"), person("Aarav", 2, "male"), person("Anaya", 2, "female")],
  edges: [
    parent("Suresh", "Ramesh"), parent("Kamala", "Ramesh"),
    parent("Hari", "Sunita"), parent("Savitri", "Sunita"),
    parent("Ramesh", "Aarav"), parent("Sunita", "Aarav"), parent("Ramesh", "Anaya"), parent("Sunita", "Anaya"),
  ],
  links: [
    { a: "Suresh", b: "Kamala", kind: "union", type: "spouse" },
    { a: "Hari", b: "Savitri", kind: "union", type: "spouse" },
    { a: "Sunita", b: "Ramesh", kind: "union", type: "spouse" },
  ],
  rootId: "Ramesh",
});

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe("the family chart's connectors (ADR-0037)", () => {
  it("keeps parallel typed parent facts visibly distinct in focused charts", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const graph: GraphOut = { root_id: "A", direction: "descendants", depth: 1, truncated: false, nodes: [person("A", 0, "male"), person("B", 1, "female")], edges: [parent("A", "B"), { source: "A", target: "B", type: "adoptive_parent", lineage: "legal" }], unions: [] };
    const { container } = renderWithProviders(<TreeChart graph={graph} onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />);
    const paths = [...container.querySelectorAll("[data-parent-edge]")];
    expect(paths).toHaveLength(2);
    expect(new Set(paths.map((p) => p.getAttribute("d"))).size).toBe(2);
    expect(paths.map((p) => p.getAttribute("stroke-dasharray"))).toContain("6 4");
  });

  it("shows parallel recorded union years once without overprinting labels or rings", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const l = layoutFamily({ nodes: [person("A", 0, "male"), person("B", 0, "female")], edges: [], links: [{ a: "A", b: "B", kind: "union", type: "spouse", start_year: 1962 }, { a: "A", b: "B", kind: "union", type: "separated_spouse", start_year: 1992 }] });
    const { container } = renderWithProviders(<TreeChart layout={l} viewKey="parallel" onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />);
    expect(container.querySelectorAll("[data-married]")).toHaveLength(1);
    expect(container.querySelector("[data-married]")).toHaveTextContent("m. 1962, 1992");
    expect(container.querySelectorAll("[data-ring]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-couple]")).toHaveLength(2);
  });

  it("reserves room for the recorded marriage year between two leaf ancestors", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const graph: GraphOut = { root_id: "C", direction: "ancestors", depth: 1, truncated: false, nodes: [person("C", 0, "male"), person("A", -1, "male"), person("B", -1, "female")], edges: [parent("A", "C"), parent("B", "C")], unions: [{ id: "u", a: "A", b: "B", type: "spouse", start_year: 1992 }] };
    const { container } = renderWithProviders(<TreeChart graph={graph} onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />);
    expect(container.querySelector("[data-married]")).toHaveTextContent("m. 1992");
    expect(container.querySelectorAll("[data-ring]")).toHaveLength(1);
  });

  it("joins each couple with a ring, hangs children from it and names each child's role", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const { container } = renderWithProviders(
      <TreeChart layout={layout} viewKey="k" onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />,
    );
    expect(container.querySelectorAll("[data-ring]")).toHaveLength(3);
    // one line set per couple with children: never one line from each parent
    const units = [...container.querySelectorAll("[data-unit]")].map((u) => u.getAttribute("data-unit"));
    expect(units.sort()).toEqual(["Hari+Savitri", "Kamala+Suresh", "Ramesh+Sunita"]);
    const roles = [...container.querySelectorAll("[data-role]")].map((r) => r.textContent);
    expect(roles.sort()).toEqual(["Daughter", "Daughter", "Son", "Son"]); // Sunita, Anaya; Ramesh, Aarav
    // the wife's parents' line and the husband's parents' line differ in colour
    const colour = (key: string) => container.querySelector(`[data-unit="${key}"]`)!.getAttribute("stroke");
    expect(colour("Hari+Savitri")).not.toBe(colour("Kamala+Suresh"));
    expect(colour("Ramesh+Sunita")).toBe(colour("Kamala+Suresh"));
    // the line to the children is one line out of the ring; and the key says whose colour is whose
    expect(container.querySelectorAll('[data-unit="Ramesh+Sunita"] [data-trunk]')).toHaveLength(1);
    const key = screen.getByRole("list", { name: "What the lines mean" });
    for (const what of ["Husband and wife", "Father's line", "Mother's family", "Other families"]) expect(key).toHaveTextContent(what);
    // sex is in the accessible name, not only in colour
    expect(screen.getByRole("button", { name: /^Sunita.*Female/ })).toBeInTheDocument();
  });

  it("shows the recorded marriage year above the ring and a née line for a birth surname", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const sunita = person("Sunita", 1, "female");
    const withNee = layoutFamily({
      nodes: [person("Ramesh", 1, "male"), { ...sunita, person: { ...sunita.person!, birth_surname: "Mishra" } }, person("Aarav", 2, "male")],
      edges: [parent("Ramesh", "Aarav"), parent("Sunita", "Aarav")],
      links: [{ a: "Ramesh", b: "Sunita", kind: "union", type: "spouse", start_year: 1992 }],
      rootId: "Ramesh",
    });
    const { container } = renderWithProviders(
      <TreeChart layout={withNee} viewKey="k" onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />,
    );
    expect([...container.querySelectorAll("[data-married]")].map((e) => e.textContent)).toEqual(["m. 1992"]);
    expect([...container.querySelectorAll("[data-nee]")].map((e) => e.textContent)).toEqual(["née Mishra"]);
    // both are in the accessible names too
    expect(screen.getByRole("button", { name: /^Sunita.*née Mishra.*married in 1992/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Ramesh.*married in 1992/ })).toBeInTheDocument();
  });

  it("shows no year when none is recorded and no née line without a birth surname", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const { container } = renderWithProviders(
      <TreeChart layout={layout} viewKey="k" onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />,
    );
    expect(container.querySelectorAll("[data-married]")).toHaveLength(0);
    expect(container.querySelectorAll("[data-nee]")).toHaveLength(0);
  });

  it("shows the marriage year in the focused descendant view too", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const p = (id: string, sex: "male" | "female") => ({ id, display_name: id, profile_status: "deceased" as const, sex_at_birth: sex });
    const graph: GraphOut = {
      root_id: "dada",
      direction: "descendants",
      depth: 2,
      truncated: false,
      nodes: [
        { id: "dada", person: p("dada", "male"), generation: 0 },
        { id: "dadi", person: p("dadi", "female"), generation: 0, partner: true },
        { id: "son", person: p("son", "male"), generation: 1 },
      ],
      edges: [
        { source: "dada", target: "son", type: "biological_parent", lineage: "biological" },
        { source: "dadi", target: "son", type: "biological_parent", lineage: "biological" },
      ],
      unions: [{ id: "u1", a: "dada", b: "dadi", type: "spouse", start_year: 1962 }],
    };
    const { container } = renderWithProviders(<TreeChart graph={graph} onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />);
    expect([...container.querySelectorAll("[data-married]")].map((e) => e.textContent)).toEqual(["m. 1962"]);
    expect(container.querySelectorAll("[data-ring]")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^dada.*married in 1962/ })).toBeInTheDocument();
  });

  it("hops one family's line over another's with a semicircle where they cross", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const card = (id: string, x: number, y: number) => ({
      node: { id, generation: y / 132, hidden: false, person: { id, display_name: id, profile_status: "deceased" as const, sex_at_birth: null } },
      x, y, children: [], collapsed: false, hiddenDescendants: 0,
    });
    const crossing = {
      nodes: new Map([["A", card("A", 0, 0)], ["A1", card("A1", 0, 132)], ["A2", card("A2", 600, 132)], ["B", card("B", 300, 0)], ["B1", card("B1", -200, 132)]]),
      edges: [
        { source: "A", target: "A1", type: "biological_parent" as const },
        { source: "A", target: "A2", type: "biological_parent" as const },
        { source: "B", target: "B1", type: "biological_parent" as const },
      ],
      couples: [],
      width: 800,
      height: 332,
      rows: new Map(),
      rootId: "A",
    };
    const { container } = renderWithProviders(
      <TreeChart layout={crossing} viewKey="k" onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />,
    );
    const bar = container.querySelector('[data-unit="B"] [data-bar]')!;
    expect(bar.getAttribute("data-hops")).toBe("1");
    expect(bar.getAttribute("d")).toMatch(/H86 A6,6 0 0 1 98,[0-9.]+ H392$/);
    expect(container.querySelector('[data-unit="A"] [data-bar]')!.hasAttribute("data-hops")).toBe(false);
  });
});

it("keeps focused-view spouses connected after a saved vertical card move", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ id: "viewer" })));
  localStorage.setItem("vsh-layout:viewer:focused:rows-v3", JSON.stringify({ B: { x: 208, y: 132 } }));
  const graph: GraphOut = {
    root_id: "A", direction: "descendants", depth: 1, truncated: false,
    nodes: ["A", "B"].map((id) => ({ id, generation: 0, partner: id === "B", person: { id, display_name: id, profile_status: "unknown", sex_at_birth: null } })),
    edges: [], unions: [{ id: "u", a: "A", b: "B", type: "spouse" }],
  };
  const { container } = renderWithProviders(<TreeChart graph={graph} layoutKey="focused" collapsed={new Set()} onToggleCollapse={vi.fn()} onOpen={vi.fn()} />);
  await waitFor(() => expect(container.querySelector('[data-id="B"]')).toHaveAttribute("transform", "translate(208,132)"));
  const union = container.querySelector('path[stroke="#b4441c"]');
  expect(union).toHaveAttribute("d", "M184,34 C196,34 196,166 208,166");
});

describe("the family control on a card (ADR-0040)", () => {
  it("draws only where offered, toggles on click and with F, and names the key", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const toggle = vi.fn();
    const control = (n: { id: string }) => (n.id === "Sunita" ? "show" : n.id === "Ramesh" ? "hide" : null);
    const { container } = renderWithProviders(
      <TreeChart
        layout={layout}
        viewKey="k"
        onOpen={() => {}}
        collapsed={new Set()}
        onToggleCollapse={() => {}}
        familyControl={control}
        onFamilyToggle={toggle}
      />,
    );
    const marks = [...container.querySelectorAll("[data-family]")].map((g) => g.getAttribute("data-family"));
    expect(marks.sort()).toEqual(["hide", "show"]);
    fireEvent.click(container.querySelector('[data-family="show"]')!);
    expect(toggle).toHaveBeenLastCalledWith("Sunita");
    const card = screen.getByRole("button", { name: /^Ramesh.*press F/i });
    fireEvent.keyDown(card, { key: "f" });
    expect(toggle).toHaveBeenLastCalledWith("Ramesh");
    // no control, no key: F on a card without a branch does nothing
    fireEvent.keyDown(screen.getByRole("button", { name: /^Aarav/ }), { key: "f" });
    expect(toggle).toHaveBeenCalledTimes(2);
  });
});

describe("touch", () => {
  it("zooms when two fingers move apart, and a tap still opens a person afterwards", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const onSelect = vi.fn();
    const { container } = renderWithProviders(<TreeChart layout={layout} viewKey="k" onOpen={() => {}} onSelect={onSelect} collapsed={new Set()} onToggleCollapse={() => {}} />);
    const scale = () => Number(container.querySelector('g[transform*="scale"]')!.getAttribute("transform")!.match(/scale\(([\d.]+)/)![1]);
    const card = screen.getByRole("button", { name: /^Ramesh,/ });
    const surface = container.querySelector(".touch-none")!;
    // jsdom has no PointerEvent fields on its synthetic events, so build them
    const touch = (type: string, id: number, x: number) => {
      const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: 100 });
      Object.assign(e, { pointerId: id, pointerType: "touch" });
      fireEvent(surface, e);
    };
    const before = scale();
    touch("pointerdown", 1, 100);
    touch("pointerdown", 2, 200);
    touch("pointermove", 2, 250);
    expect(scale()).toBeCloseTo(before * 1.5, 2);
    touch("pointerup", 1, 100);
    touch("pointerup", 2, 250);
    touch("pointerdown", 3, 100);
    touch("pointerup", 3, 100);
    fireEvent.click(card);
    expect(onSelect).toHaveBeenCalledWith("Ramesh");
  });

  it("moves the chart when dragged by a card, and opens the person only on a tap", () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: { code: "unauthenticated", message: "", details: null } }, 401)));
    const onSelect = vi.fn();
    const { container } = renderWithProviders(<TreeChart layout={layout} viewKey="k" onOpen={() => {}} onSelect={onSelect} collapsed={new Set()} onToggleCollapse={() => {}} />);
    const at = () => container.querySelector('g[transform*="scale"]')!.getAttribute("transform")!.match(/translate\(([-\d.]+),([-\d.]+)/)!.slice(1).map(Number);
    const card = screen.getByRole("button", { name: /^Ramesh,/ });
    const send = (type: string, x: number, y: number, pointerType = "touch") => {
      const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
      Object.assign(e, { pointerId: 1, pointerType });
      fireEvent(card, e);
    };
    for (const kind of ["touch", "mouse"]) {
      onSelect.mockClear();
      const [x, y] = at();
      send("pointerdown", 100, 100, kind);
      send("pointermove", 104, 103, kind);
      expect(at(), "a finger is never quite still").toEqual([x, y]);
      send("pointermove", 160, 70, kind);
      expect(at()).toEqual([x + 60, y - 30]);
      send("pointerup", 160, 70, kind);
      fireEvent.click(card); // some browsers still send one
      expect(onSelect).not.toHaveBeenCalled();
      send("pointerdown", 100, 100, kind);
      send("pointermove", 103, 102, kind);
      send("pointerup", 103, 102, kind);
      fireEvent.click(card);
      expect(onSelect).toHaveBeenCalledWith("Ramesh");
    }
  });
});

describe("the first view on a phone", () => {
  it("holds a couple whole, among as many relatives as fit", () => {
    // a wide row of brothers and sisters: far too wide for a phone
    const kids = Array.from({ length: 14 }, (_, i) => person(`Kid${i}`, 1, "male"));
    const wide = layoutFamily({
      nodes: [person("Suresh", 0, "male"), person("Kamala", 0, "female"), ...kids],
      edges: kids.flatMap((k) => [parent("Suresh", k.id), parent("Kamala", k.id)]),
      links: [{ a: "Suresh", b: "Kamala", kind: "union", type: "spouse" }],
      rootId: "Suresh",
    });
    const v = phoneView(wide, "Suresh", 358, 500, 0.85);
    expect(v.k).toBeGreaterThanOrEqual(0.62);
    const box = (id: string) => ({ l: wide.nodes.get(id)!.x * v.k + v.x, r: (wide.nodes.get(id)!.x + NODE_W) * v.k + v.x, t: wide.nodes.get(id)!.y * v.k + v.y, b: (wide.nodes.get(id)!.y + NODE_H) * v.k + v.y });
    const inside = (id: string) => box(id).l >= 0 && box(id).r <= 358 && box(id).t >= 0 && box(id).b <= 500;
    expect(inside("Suresh") && inside("Kamala")).toBe(true);
    expect(kids.some((k) => inside(k.id))).toBe(true);
  });
});

describe("the controls on a card", () => {
  it("keep 44 px for a finger at the opening zoom, and 14 px at the most towards the name", async () => {
    const { container } = renderWithProviders(<TreeChart layout={layout} viewKey="k" onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />);
    const k = Number(container.querySelector('g[transform*="scale"]')!.getAttribute("transform")!.match(/scale\(([\d.]+)/)![1]);
    const hit = container.querySelector("[data-fold] [data-hit]")!;
    expect(Number(hit.getAttribute("height")) * k).toBeGreaterThanOrEqual(43.9);
    expect(Number(hit.getAttribute("width")) * k).toBeGreaterThanOrEqual(24);
    // the disc people see is what it was
    expect(hit.nextElementSibling).toHaveAttribute("width", "24");
  });
  it("counts generations from the oldest row", () => {
    renderWithProviders(<TreeChart layout={layout} viewKey="k" onOpen={() => {}} collapsed={new Set()} onToggleCollapse={() => {}} />);
    const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? "");
    expect(names.some((n) => /generation 1\b/.test(n))).toBe(true);
    expect(names.some((n) => /generation (0|-\d)/.test(n))).toBe(false);
  });
});

describe("the names of the branches", () => {
  it("never lie on a card, on each other or under the controls, wherever the chart stands", () => {
    const kids = Array.from({ length: 9 }, (_, i) => person(`Kid${i}`, 1, "male"));
    const grand = kids.flatMap((k, i) => [0, 1].map((j) => ({ n: person(`G${i}${j}`, 2, "male"), of: k.id })));
    const wide = layoutFamily({
      nodes: [person("Suresh", 0, "male"), person("Kamala", 0, "female"), ...kids, ...grand.map((g) => g.n)],
      edges: [...kids.flatMap((k) => [parent("Suresh", k.id), parent("Kamala", k.id)]), ...grand.map((g) => parent(g.of, g.n.id))],
      links: [{ a: "Suresh", b: "Kamala", kind: "union", type: "spouse" }],
      rootId: "Suresh",
    });
    const lines = familyLines(wide);
    const corner = { x: 298, y: 308, w: 60, h: 192 };
    let seen = 0;
    for (let i = 0; i < 40; i++) {
      const view = { x: -300 + i * 7.3, y: 90 + i * 1.37, k: 0.2 + i * 0.003 };
      const { container } = renderWithProviders(<svg><BranchNames layout={wide} lines={lines} view={view} size={{ w: 358, h: 500 }} covered={[corner]} onGo={() => {}} /></svg>);
      const labels = [...container.querySelectorAll("[data-branch-names] g")].map((g) => {
        const [x, y] = g.getAttribute("transform")!.match(/-?[\d.]+/g)!.map(Number);
        const r = g.querySelector("rect")!;
        return { x, y, w: Number(r.getAttribute("width")), h: Number(r.getAttribute("height")) };
      });
      const cards = [...wide.nodes.values()].map((n) => ({ x: n.x * view.k + view.x, y: n.y * view.k + view.y, w: NODE_W * view.k, h: NODE_H * view.k }));
      const hit = (a: typeof corner, b: typeof corner) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      labels.forEach((l, j) => expect([...cards, corner, ...labels.slice(j + 1)].some((o) => hit(l, o)), `${i}:${j}`).toBe(false));
      seen += labels.length;
    }
    expect(seen).toBeGreaterThan(40);
  });
});
