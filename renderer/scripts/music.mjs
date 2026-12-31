// Music for a growing family, composed here from numbers alone (ADR-0055 §4): a quiet drone and
// plucked notes on the five-note scale of raga Bhupali, one as each person appears. No recording,
// sample or outside melody is used. The same film always has the same music.
import { closeSync, openSync, writeSync } from "node:fs";

export const RATE = 44100;
const SA = 146.83; // D3
const SCALE = [0, 2, 4, 7, 9]; // Sa Re Ga Pa Dha
const pitch = (step) => SA * 2 ** (Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5] / 12);
/** The order in which notes answer the people: a calm rise and fall that always comes home to Sa. */
const PHRASE = [5, 7, 8, 7, 6, 5, 3, 4, 5, 6, 7, 10, 9, 8, 7, 5, 6, 7, 5, 4, 3, 5];
const ENDING = [5, 7, 8, 10];

/** A plucked string (Karplus and Strong, 1983): a burst of noise that a short loop turns into a note. */
function pluck(out, at, freq, seconds, level, { pan = 0, soft = 0.5, decay = 0.997 } = {}) {
  const period = RATE / freq - 0.5;
  const n = Math.floor(period), part = period - n;
  const tune = (1 - part) / (1 + part);
  const loop = new Float32Array(n);
  let seed = Math.round(freq * 1000) >>> 0, smooth = 0;
  for (let i = 0; i < n; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    smooth += (seed / 2 ** 31 - 1 - smooth) * (1 - soft);
    loop[i] = smooth;
  }
  const mean = loop.reduce((a, b) => a + b, 0) / n;
  const peak = loop.reduce((a, b) => Math.max(a, Math.abs(b - mean)), 1e-6);
  for (let i = 0; i < n; i++) loop[i] = (loop[i] - mean) / peak;
  const start = Math.round(at * RATE), long = Math.min(Math.round(seconds * RATE), out[0].length - start);
  const left = level * Math.cos(((pan + 1) * Math.PI) / 4), right = level * Math.sin(((pan + 1) * Math.PI) / 4);
  let before = 0, x1 = 0, y1 = 0;
  for (let i = 0; i < long; i++) {
    const k = i % n, x = loop[k];
    const low = 0.5 * (x + before) * decay;
    before = x;
    const y = tune * low + x1 - tune * y1; // the fraction of a sample that keeps the note in tune
    x1 = low;
    y1 = y;
    loop[k] = y;
    const edge = Math.min(1, i / 60, (long - i) / 4000);
    out[0][start + i] += x * left * edge;
    out[1][start + i] += x * right * edge;
  }
}

/** A small room: four echoes that feed themselves, on each side. */
function room(channel, times) {
  const wet = new Float32Array(channel.length);
  for (const ms of times) {
    const d = Math.round((ms * RATE) / 1000), line = new Float32Array(d);
    let dull = 0;
    for (let i = 0; i < channel.length; i++) {
      const y = line[i % d];
      dull += (y - dull) * 0.45;
      line[i % d] = channel[i] + dull * 0.76;
      wet[i] += y * 0.25;
    }
  }
  for (let i = 0; i < channel.length; i++) channel[i] += wet[i] * 0.3;
}

/** The notes of a film: `at` in seconds, `step` on the scale. */
export function notes({ frames, fps, beats, finale }) {
  const end = frames / fps, out = [];
  const stop = finale === null ? end - 3 : finale / fps;
  let last = -1, i = 0;
  const play = (at, level) => {
    out.push({ at, step: PHRASE[i++ % PHRASE.length], level });
    last = at;
  };
  /** Quiet notes where nobody appears for a while. */
  const fill = (until) => {
    while (until - last > 2.2) play(last < 0 ? 0.6 : last + 1.1, 0.42);
  };
  for (const at of beats.map((b) => b / fps).filter((b) => b < stop)) {
    if (at - last < 0.2) continue; // many people at once are one note
    fill(at);
    play(at, 1);
  }
  fill(stop);
  if (finale !== null) ENDING.forEach((step, k) => out.push({ at: finale / fps + k * 0.36, step, level: 1.1 }));
  return out.filter((n) => n.at >= 0 && n.at < end - 0.5);
}

/** The piece as two channels between -1 and 1. */
export function compose(film) {
  const seconds = film.frames / film.fps, size = Math.round(seconds * RATE);
  const out = [new Float32Array(size), new Float32Array(size)];
  // the drone of a tanpura: Pa, Sa, Sa, and the low Sa
  [[-2, 0.13, -0.3], [0, 0.12, 0.3], [0, 0.12, -0.15], [-5, 0.16, 0]].forEach(([step, level, pan], k) => {
    for (let at = 0.1 + k * 1.05; at < seconds - 1; at += 4.2) pluck(out, at, pitch(step), 5.5, level, { pan, soft: 0.72, decay: 0.9988 });
  });
  notes(film).forEach(({ at, step, level }, k) => {
    pluck(out, at, pitch(step), 3.2, 0.3 * level, { pan: k % 2 ? 0.35 : -0.35, soft: 0.45, decay: 0.9965 });
    pluck(out, at, pitch(step + 5), 1.6, 0.06 * level, { pan: k % 2 ? 0.5 : -0.5, soft: 0.3, decay: 0.994 });
  });
  room(out[0], [29.7, 37.1, 41.1, 43.7]);
  room(out[1], [30.9, 35.3, 40.3, 44.9]);
  let peak = 1e-6;
  for (const c of out) for (const x of c) peak = Math.max(peak, Math.abs(x));
  const fadeIn = RATE, fadeOut = Math.min(size / 2, 3 * RATE);
  for (const c of out)
    for (let i = 0; i < size; i++) c[i] *= (0.5 / peak) * Math.min(1, i / fadeIn) * Math.min(1, (size - 1 - i) / fadeOut) ** 1.5;
  return out;
}

/** Writes the piece as a 16-bit stereo WAV file. */
export function writeMusic(file, film) {
  const [l, r] = compose(film);
  const data = Buffer.alloc(l.length * 4);
  for (let i = 0; i < l.length; i++) {
    data.writeInt16LE(Math.round(l[i] * 32767), i * 4);
    data.writeInt16LE(Math.round(r[i] * 32767), i * 4 + 2);
  }
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  const out = openSync(file, "w");
  writeSync(out, head);
  writeSync(out, data);
  closeSync(out);
}
