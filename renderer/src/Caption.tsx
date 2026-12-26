import { interpolate } from "./stage";
import type { Theme } from "./theme";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** The relationship a film ends on, in words (ADR-0055 §3). `at` counts frames from its beginning. */
export function Caption({ text, at, theme, place }: { text: string; at: number; theme: Theme; place: { top?: number; bottom?: number } }) {
  const shown = interpolate(at, [26, 38], [0, 1], clamp);
  if (shown <= 0) return null;
  return (
    <div style={{ position: "absolute", left: 60, right: 60, ...place, display: "flex", justifyContent: "center", opacity: shown, transform: `translateY(${(1 - shown) * 10}px)` }}>
      <div style={{ background: theme.accent, color: theme.background, borderRadius: 12, padding: "11px 26px", fontSize: text.length > 80 ? 23 : 28, lineHeight: 1.35, fontWeight: 600, textAlign: "center" }}>{text}</div>
    </div>
  );
}
