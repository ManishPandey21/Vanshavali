import { lineageDash } from "@app/components/tree/ConnectorLines";
import type { Theme } from "./theme";
import type { Say } from "./words";

export type KeyItem = "marriage" | "ended" | "couple" | "birth" | "adopted" | "step" | "other";
const ENDED = ["divorced_spouse", "separated_spouse"];

/** Only the lines this picture uses; nothing at all when every line is a plain line of descent. */
export function keyOf(edges: { type?: string | null; lineage?: string | null }[], unions: { type?: string | null }[], ties: boolean): KeyItem[] {
  const dashes = new Set(edges.map((e) => lineageDash(e.lineage, e.type ?? undefined)));
  const used: [KeyItem, boolean][] = [
    ["marriage", unions.some((u) => !ENDED.includes(u.type ?? ""))],
    ["ended", unions.some((u) => ENDED.includes(u.type ?? ""))],
    ["couple", ties],
    ["birth", dashes.has(undefined)],
    ["adopted", dashes.has(lineageDash("legal"))],
    ["step", dashes.has(lineageDash("social"))],
    ["other", dashes.has(lineageDash("ritual"))],
  ];
  const items = used.filter(([, on]) => on).map(([k]) => k);
  return items.every((k) => k === "birth") ? [] : items;
}

export function LineKey({ items, say, theme, tone = theme.paternal }: { items: KeyItem[]; say: Say; theme: Theme; /** Colour of the lines of descent in this picture. */ tone?: string }) {
  const line = (dash?: string) => <path d="M0,8 H34" stroke={tone} strokeWidth={2.5} strokeDasharray={dash} />;
  const double = (dash?: string) => (
    <>
      <path d="M0,8 H34" stroke={theme.marriage} strokeWidth={7} strokeDasharray={dash} />
      <path d="M0,8 H34" stroke={theme.background} strokeWidth={3} />
    </>
  );
  const mark: Record<KeyItem, JSX.Element> = {
    marriage: double(),
    ended: double("4 3"),
    couple: <path d="M0,8 H34" stroke={theme.muted} strokeWidth={2.5} />,
    birth: line(),
    adopted: line(lineageDash("legal")),
    step: line(lineageDash("social")),
    other: line(lineageDash("ritual")),
  };
  return (
    <div style={{ display: "flex", gap: 22, whiteSpace: "nowrap" }}>
      {items.map((k) => (
        <span key={k} style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <svg width={34} height={16}>{mark[k]}</svg>
          {say(`key_${k}`)}
        </span>
      ))}
    </div>
  );
}
