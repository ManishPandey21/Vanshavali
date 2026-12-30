// The music of a growing film (ADR-0055 §4): made from numbers, the same every time, never loud.
import assert from "node:assert/strict";
import { test } from "node:test";
import { RATE, compose, notes } from "./music.mjs";

const film = { frames: 600, fps: 30, beats: [90, 91, 92, 120, 300], finale: 450 };
const loud = (c, from, to) => Math.sqrt(c.subarray(from * RATE, to * RATE).reduce((a, x) => a + x * x, 0) / ((to - from) * RATE));

test("a note answers each person; many at once are one note; a pause is not silent", () => {
  const at = notes(film).map((n) => n.at);
  assert.ok(at.includes(3) && at.includes(4) && at.includes(10));
  assert.ok(!at.includes(91 / 30));
  const sorted = [...at].sort((a, b) => a - b);
  for (let i = 1; i < sorted.length && sorted[i] < 15; i++) assert.ok(sorted[i] - sorted[i - 1] <= 2.3);
  assert.equal(at.filter((t) => t >= 15).length, 4, "the relationship has a phrase of its own");
});

test("it lasts as long as the film, stays quiet, and fades out", () => {
  const [l, r] = compose(film);
  assert.equal(l.length, 20 * RATE);
  for (const c of [l, r]) {
    assert.ok(c.every((x) => Math.abs(x) <= 0.51), "never loud");
    assert.ok(loud(c, 5, 10) > 0.01, "something is heard");
    assert.ok(Math.abs(c[0]) < 1e-3 && Math.abs(c.at(-1)) < 1e-3, "no click at either end");
    assert.ok(loud(c, 19, 20) < loud(c, 15, 17) / 3, "it fades");
  }
});

test("the same film always has the same music, and a plucked note is in tune", () => {
  assert.deepEqual(compose(film)[0].subarray(0, RATE * 4), compose(film)[0].subarray(0, RATE * 4));
  // one note alone, an octave above Sa: the loudest period near 293.66 Hz
  const [c] = compose({ frames: 240, fps: 30, beats: [60], finale: null });
  const part = c.subarray(2.2 * RATE, 2.6 * RATE);
  const power = (f) => {
    let re = 0, im = 0;
    part.forEach((x, i) => { re += x * Math.cos((2 * Math.PI * f * i) / RATE); im += x * Math.sin((2 * Math.PI * f * i) / RATE); });
    return re * re + im * im;
  };
  assert.ok(power(293.66) > 4 * power(285) && power(293.66) > 4 * power(302));
});

test("films with nobody to follow, or very short, still have valid sound", () => {
  for (const f of [{ frames: 60, fps: 30, beats: [], finale: null }, { frames: 300, fps: 30, beats: [], finale: 100 }]) for (const c of compose(f)) assert.ok(c.every(Number.isFinite));
});
