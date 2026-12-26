/**
 * What the drawings know about time (ADR-0051 §3): the frame that is asked for, and the film's length.
 * HyperFrames asks for one frame after another (`hf-seek`); each picture depends on that number alone.
 */
import { createContext, useContext, type CSSProperties, type ReactNode } from "react";

export interface Clock {
  frame: number;
  durationInFrames: number;
}
export const StageContext = createContext<Clock>({ frame: 0, durationInFrames: 1 });
export const useCurrentFrame = () => useContext(StageContext).frame;
export const useDuration = () => useContext(StageContext).durationInFrames;

type Edge = "clamp" | "extend";
/** The value at `x` on the line through the given points; beyond the ends it goes on unless clamped. */
export function interpolate(x: number, from: readonly number[], to: readonly number[], { extrapolateLeft = "extend", extrapolateRight = "extend" }: { extrapolateLeft?: Edge; extrapolateRight?: Edge } = {}): number {
  if (x < from[0] && extrapolateLeft === "clamp") return to[0];
  if (x > from[from.length - 1] && extrapolateRight === "clamp") return to[to.length - 1];
  let i = 1;
  while (i < from.length - 1 && x > from[i]) i++;
  return to[i - 1] + ((x - from[i - 1]) / (from[i] - from[i - 1])) * (to[i] - to[i - 1]);
}

/** From 0 to 1 with a slight overshoot, settled after about a second. */
export function settle(seconds: number): number {
  if (seconds <= 0) return 0;
  const damping = 7, turn = 7.14; // a spring of stiffness 100, damping 14 and mass 1
  return 1 - Math.exp(-damping * seconds) * (Math.cos(turn * seconds) + (damping / turn) * Math.sin(turn * seconds));
}

export function Fill({ style, children }: { style?: CSSProperties; children?: ReactNode }) {
  return <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", ...style }}>{children}</div>;
}
