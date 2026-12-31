import { describe, expect, it } from "vitest";
import type { GraphOut } from "../api/types";
import { POSTER_DESIGNS, POSTER_ROOM, designSlots, pictureSize, posterGenerations, posterSlots } from "./cards";
import { familyBook } from "./familyBook";

type Status = "living" | "deceased";
const node = (id: string, generation: number, sex: string, status: Status, over: object = {}) => ({
  id,
  generation,
  hidden: false,
  person: { id, display_name: id, sex_at_birth: sex, profile_status: status, birth_year: 1950, death_year: status === "deceased" ? 2001 : null },
  ...over,
});
const graph = (nodes: unknown[], edges: [string, string][], unions: [string, string][] = []) =>
  ({ root_id: "Asha", nodes, edges: edges.map(([source, target]) => ({ source, target })), unions: unions.map(([a, b]) => ({ a, b })) }) as unknown as GraphOut;

const family = graph(
  [node("Asha", 0, "female", "living"), node("Lalitha", 1, "female", "living"), node("Ravi", 1, "male", "deceased"), node("secret", 2, "male", "living", { hidden: true, person: null })],
  [
    ["Lalitha", "Asha"],
    ["Ravi", "Asha"],
    ["secret", "Ravi"],
  ],
  [["Ravi", "Lalitha"]],
);

describe("the five-generation poster", () => {
  it("puts the father first and the mother second, whatever order the server sends", () => {
    const s = posterSlots(family, "Private");
    expect(s).toHaveLength(7); // Asha, her parents and a grandparent; nobody older is recorded
    expect([s[0]?.name, s[1]?.name, s[2]?.name]).toEqual(["Asha", "Ravi", "Lalitha"]);
  });
  it("prints years only for people who have died, and never names someone hidden", () => {
    const s = posterSlots(family, "Private");
    expect(s[0]?.years).toBeNull();
    expect(s[2]?.years).toBeNull();
    expect(s[1]?.years).toBe("1950 – 2001");
    expect(s[3]).toEqual({ name: "Private", years: null });
    expect(JSON.stringify(s)).not.toContain("secret");
  });
});

describe("a poster has no empty generations", () => {
  const line = (n: number) => {
    const ids = ["Asha", ...Array.from({ length: n - 1 }, (_, i) => `a${i}`)];
    return graph(ids.map((id, i) => node(id, i, "male", "deceased")), ids.slice(1).map((id, i): [string, string] => [id, ids[i]!]));
  };
  it.each([[1, 1], [2, 3], [3, 7], [4, 15], [5, 31], [7, 31]])("%i recorded generations take %i places", (n, places) => {
    const s = posterSlots(line(n), "Private");
    expect(s).toHaveLength(places);
    expect(posterGenerations(s.length)).toBe(Math.min(n, 5));
  });
});

describe("the poster designs", () => {
  const ids = ["Asha", ...Array.from({ length: 8 }, (_, i) => `a${i}`)];
  const long = graph(ids.map((id, i) => node(id, i, "male", "deceased")), ids.slice(1).map((id, i): [string, string] => [id, ids[i]!]));
  it.each(POSTER_DESIGNS)("%s shows as many generations as it has room for, on a sheet every phone can draw", (design) => {
    const slots = posterSlots(long, "Private", POSTER_ROOM[design]);
    expect(posterGenerations(slots.length)).toBe(POSTER_ROOM[design]);
    const [w, h] = pictureSize({ kind: "poster", title: "", subtitle: "", blank: "", slots, design });
    expect(w * h).toBeLessThan(16_777_216); // the most iOS Safari draws
    expect(Math.max(w, h) / Math.min(w, h)).toBeCloseTo({ wall: 1.5, half: 1.5, wide: 1.5, circle: 1 }[design as string] ?? Math.SQRT2, 1); // 36 by 24 or 24 by 24 inches, or A-series paper
  });
  it("the wall tree leaves out the oldest generations that would not fit side by side, and says so", () => {
    const all = Array.from({ length: 63 }, (_, i) => `p${i}`);
    const wide = { ...graph(all.map((id, i) => node(id, Math.floor(Math.log2(i + 1)), i % 2 ? "male" : "female", "deceased")), all.slice(1).map((id, i): [string, string] => [id, all[Math.floor(i / 2)]!])), root_id: "p0" };
    expect(designSlots("branches", wide, "Private")).toHaveLength(63);
    expect(designSlots("wall", wide, "Private")).toHaveLength(31); // sixteen names in the top row, not thirty-two
    expect(designSlots("wall", long, "Private").filter(Boolean)).toHaveLength(8); // a single line of eight fits
  });
});

describe("the family book", () => {
  it("runs from the oldest generation down, with partners and children", () => {
    const book = familyBook(family);
    expect(book.map((c) => c.entries.map((e) => e.person.display_name))).toEqual([["Ravi", "Lalitha"], ["Asha"]]);
    const ravi = book[0]!.entries[0]!;
    expect(ravi).toMatchObject({ partners: ["Lalitha"], children: ["Asha"], parents: [] });
  });
  it("leaves hidden relatives out altogether", () => {
    expect(JSON.stringify(familyBook(family))).not.toContain("secret");
  });
});
