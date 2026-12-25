import { describe, expect, it } from "vitest";
import { focusFamily, openTowards, type FocusInput } from "./familyFocus";

const sexOf: Record<string, string> = { Dada: "male", Dadi: "female", Papa: "male", Mummy: "female", Nana: "male", Nani: "female", ParNana: "male", Me: "male", Wife: "female", Sasur: "male", Saas: "female", SasurBap: "male", Sala: "male", Salhaj: "female", SalhajBap: "male", Beti: "female", Damad: "male", Samdhi: "male", Samdhan: "female", Natini: "female" };
const parent = (kids: string[], ...parents: string[]) => kids.flatMap((target) => parents.map((source) => ({ source, target })));
const family: FocusInput = {
  nodes: Object.keys(sexOf).map((id) => ({ id, person: { sex_at_birth: sexOf[id] } })),
  edges: [
    ...parent(["Papa"], "Dada", "Dadi"), ...parent(["Mummy"], "Nana", "Nani"), ...parent(["Nana"], "ParNana"), ...parent(["Me"], "Papa", "Mummy"),
    ...parent(["Wife", "Sala"], "Sasur", "Saas"), ...parent(["Sasur"], "SasurBap"), ...parent(["Salhaj"], "SalhajBap"),
    ...parent(["Beti"], "Me", "Wife"), ...parent(["Damad"], "Samdhi", "Samdhan"), ...parent(["Natini"], "Beti", "Damad"),
  ],
  pairs: [["Dada", "Dadi"], ["Papa", "Mummy"], ["Nana", "Nani"], ["Me", "Wife"], ["Sasur", "Saas"], ["Sala", "Salhaj"], ["Beti", "Damad"], ["Samdhi", "Samdhan"]].map(([a, b]) => ({ a, b })),
};
const names = (s: ReadonlySet<string>) => [...s].sort();

describe("whose ancestors a chart shows (ADR-0049)", () => {
  it("keeps a wife's and a daughter's husband's ancestors closed, and the immediate family open", () => {
    const { shown, closed } = focusFamily(family, "Me");
    expect(names(shown)).toEqual(["Beti", "Dada", "Dadi", "Damad", "Me", "Mummy", "Nana", "Nani", "Natini", "Papa", "ParNana", "Wife"]);
    expect(names(closed)).toEqual(["Damad", "Wife"]);
  });

  it("opens one family at a time, all the way up, leaving those who married into it closed", () => {
    const wife = focusFamily(family, "Me", new Set(["Wife"]));
    for (const id of ["Sasur", "Saas", "SasurBap", "Sala", "Salhaj"]) expect(wife.shown.has(id)).toBe(true);
    expect(wife.shown.has("SalhajBap")).toBe(false);
    expect(wife.shown.has("Samdhi")).toBe(false);
    expect(names(wife.closed)).toEqual(["Damad", "Salhaj"]);
    const son = focusFamily(family, "Me", new Set(["Damad"]));
    expect(son.shown.has("Samdhan")).toBe(true);
    expect(son.shown.has("Sasur")).toBe(false);
  });

  it("shows the father's side, the mother's side or both", () => {
    const father = focusFamily(family, "Me", new Set(), "father");
    expect(father.shown.has("Dada")).toBe(true);
    expect(father.shown.has("Mummy")).toBe(true); // her card stays beside his
    expect(father.shown.has("Nana")).toBe(false);
    expect(father.closed.has("Mummy")).toBe(true);
    const mother = focusFamily(family, "Me", new Set(), "mother");
    expect(mother.shown.has("ParNana")).toBe(true);
    expect(mother.shown.has("Papa")).toBe(true);
    expect(mother.shown.has("Dadi")).toBe(false);
    // a side that was closed can still be opened from the card
    expect(focusFamily(family, "Me", new Set(["Mummy"]), "father").shown.has("ParNana")).toBe(true);
  });

  it("is about whoever is chosen: from the wife, the husband's parents are the closed branch", () => {
    const { shown, closed } = focusFamily(family, "Wife");
    expect(shown.has("SasurBap")).toBe(true);
    expect(shown.has("Dada")).toBe(false);
    expect(closed.has("Me")).toBe(true);
  });

  it("keeps the other parent of a child, and children from another marriage", () => {
    const g: FocusInput = { nodes: ["F", "S", "W", "X", "XP", "C", "K"].map((id) => ({ id })), edges: [...parent(["S"], "F"), ...parent(["C"], "S", "W"), ...parent(["K"], "W", "X"), ...parent(["X"], "XP")], pairs: [{ a: "S", b: "W" }] };
    const { shown, closed } = focusFamily(g, "F");
    expect(names(shown)).toEqual(["C", "F", "K", "S", "W", "X"]);
    expect(names(closed)).toEqual(["X"]);
  });

  it("shows everyone when relatives married each other, and a brother recorded only as a brother", () => {
    const cousins: FocusInput = { nodes: ["G", "A", "B", "A1", "B1", "K"].map((id) => ({ id })), edges: [...parent(["A", "B"], "G"), ...parent(["A1"], "A"), ...parent(["B1"], "B"), ...parent(["K"], "A1", "B1")], pairs: [{ a: "A1", b: "B1" }] };
    expect(focusFamily(cousins, "K").shown.size).toBe(6);
    expect(focusFamily(cousins, "K").closed.size).toBe(0);
    const linked: FocusInput = { nodes: ["Me", "Bro", "Wife", "WifeSis"].map((id) => ({ id })), edges: [], pairs: [{ a: "Me", b: "Wife" }], links: [{ a: "Me", b: "Bro", kind: "sibling" }, { a: "Wife", b: "WifeSis", kind: "sibling" }] };
    expect(names(focusFamily(linked, "Me").shown)).toEqual(["Bro", "Me", "Wife"]);
    expect(names(focusFamily(linked, "Me").closed)).toEqual(["Wife"]);
  });

  it("takes the ancestor with the most descendants for a group nobody chose, and never loses a group", () => {
    const { shown, closed } = focusFamily({ ...family, nodes: [...family.nodes, { id: "Loner" }] }, "Loner");
    expect(shown.has("Loner")).toBe(true);
    expect(shown.has("ParNana")).toBe(true);
    expect(shown.has("Natini")).toBe(true);
    expect(closed.size).toBeGreaterThan(0);
  });

  it("finds the branch to open for someone who is not shown", () => {
    expect([...openTowards(family, "Me", new Set(), "both", "SasurBap")!]).toEqual(["Wife"]);
    expect([...openTowards(family, "Me", new Set(), "father", "Nani")!]).toEqual(["Mummy"]);
    expect(openTowards(family, "Me", new Set(), "both", "SalhajBap")).toBeNull();
  });
});
