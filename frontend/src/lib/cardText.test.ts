import { describe, expect, it } from "vitest";
import { clipText, fitName, textWidth } from "./cardText";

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
