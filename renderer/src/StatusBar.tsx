import type { Theme } from "./theme";

/** The one status mark (ADR-0050 §2): solid = living, broken = passed away, outline = not recorded. */
export function StatusBar({ status, height, x, y, theme }: { status: "living" | "deceased" | "unknown"; height: number; x: number; y: number; theme: Theme }) {
  if (status === "unknown") return <rect x={x} y={y} width={4} height={height} rx={2} fill="none" stroke={theme.unknown} strokeWidth={1.2} />;
  return <line x1={x + 2} x2={x + 2} y1={y} y2={y + height} stroke={theme[status]} strokeWidth={4.5} strokeDasharray={status === "deceased" ? "6 4" : undefined} />;
}
