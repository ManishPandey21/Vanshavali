import { useMemo } from "react";
import type { PosterPerson } from "../../lib/cards";
import { FAN_FACES, fanSheet, fanShapes, type FanKind } from "../../lib/colourFan";
import { measureText } from "../../lib/colourFanCanvas";

/** A colour fan as a drawing that stays sharp at any size. Its faces must be loaded (`fanFaces`) before it is shown. */
export function ColourFan({ kind, slots, rings, bare, label }: { kind: FanKind; slots: readonly (PosterPerson | null)[]; rings: number; bare?: "emblem" | "blank"; label?: string }) {
  const shapes = useMemo(() => fanShapes(kind, slots, rings, measureText, bare), [kind, slots, rings, bare]);
  const { cx, cy, outer } = fanSheet(kind);
  const r = outer * 1.055;
  const below = kind === "half" ? outer * 0.01 : kind === "wide" ? r / 2 + 4 : r;
  return (
    <svg className="bk-fan" viewBox={`${cx - r} ${cy - r} ${r * 2} ${r + below}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {shapes.map((s, i) =>
        s.kind === "path" ? (
          <path key={i} d={s.d} fill={s.fill ?? "none"} stroke={s.stroke} strokeWidth={s.width} />
        ) : (
          <text key={i} transform={`translate(${s.x} ${s.y}) rotate(${s.turn})`} textAnchor="middle" fill={s.fill} style={{ fontFamily: FAN_FACES[s.face], fontSize: s.size, fontStyle: s.italic ? "italic" : undefined }}>
            {s.text}
          </text>
        ),
      )}
    </svg>
  );
}
