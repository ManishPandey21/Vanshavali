import { describe, expect, it } from "vitest";
import { clipText, fitName, textWidth, fitCard } from "./cardText";

describe("words on the family card", () => {
  it("keeps a short name on one line at the largest size", () => {
    expect(fitName("Ravi Rao", 120, [14, 12])).toEqual({ lines: ["Ravi Rao"], size: 14 });
  });
  it("breaks a long name between words, never inside one while a smaller size fits", () => {
    const { lines, size } = fitName("Krishnamurthy Rao", 100, [14, 13, 12]);
    expect(lines).toEqual(["Krishnamurthy", "Rao"]);
    expect(size).toBeLessThan(14);
  });
  it("parts a long first name with a hyphen before cutting letters away", () => {
    const { lines } = fitName("Subramanian Iyer", 80, [15, 14]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^Subra\w+-$/);
    expect(lines.join("").replace("-", "")).toBe("Subramanian Iyer");
  });
  it("cuts only what cannot fit, and never parts a letter from its vowel sign", () => {
    const { lines } = fitName("Satyanarayanamurthy Venkatasubrahmanyam Iyer", 90, [14, 12]);
    expect(lines).toHaveLength(2);
    for (const l of lines) expect(textWidth(l, 12, 600)).toBeLessThanOrEqual(90);
    expect(clipText("कृष्णमूर्ति", 24, 12, 600)).toMatch(/^कृ(ष्ण)?…$/);
  });
});

describe("the words of the close family's card", () => {
  const card = (over: Partial<Parameters<typeof fitCard>[0]> = {}) => fitCard({ name: "Subramanian Iyer", relation: "Pati", life: ["c. 1925–2005", "~1925–2005"], room: 78, height: 62, ...over });
  it("keeps every line whole at every text size, by coming down together to 14px at the least", () => {
    for (const zoom of [1, 1.125, 1.25]) {
      const f = card({ zoom });
      const rows = f.name.lines.length + f.relation.length + f.life.length;
      expect([...f.name.lines, ...f.relation, ...f.life].join(" ")).not.toContain("…");
      expect(f.life.join("")).toBe("~1925–2005");
      expect(Math.min(f.size, f.name.size)).toBeGreaterThanOrEqual(14);
      expect(rows * f.line).toBeLessThanOrEqual(62);
    }
  });
  it("uses the larger letters where the card has the room, and the longer way of writing the years", () => {
    const f = card({ zoom: 1.25, room: 160, relation: null, name: "Asha" });
    expect(f.size).toBe(17.5);
    expect(f.life).toEqual(["c. 1925–2005"]);
  });
  it("parts long words over two lines when one is free", () => {
    expect(card({ name: "Asha", relation: null, life: ["dates unknown"], room: 60 }).life).toEqual(["dates", "unknown"]);
  });
});
