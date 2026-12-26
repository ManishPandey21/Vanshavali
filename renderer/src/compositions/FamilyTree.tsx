import { interpolate, useCurrentFrame } from "../stage";
import { useMemo } from "react";
import { ConnectorLines, lineageDash } from "@app/components/tree/ConnectorLines";
import { clipText, fitName } from "@app/lib/cardText";
import { MARRIAGE, MATERNAL, PATERNAL } from "@app/lib/familyLines";
import { NODE_H, NODE_W } from "@app/lib/treeLayout";
import { viewAt } from "../camera";
import { Frame } from "../components";
import { CHART_H, W, drawFamily, planFamily } from "../family";
import { LineKey, keyOf } from "../LineKey";
import { StatusBar } from "../StatusBar";
import { themeOf, type Theme } from "../theme";
import { TITLE_FRAMES } from "../timing";
import type { FamilyTreePayload, RenderProps, TreeNode } from "../types";
import { counted, sayer } from "../words";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ROOM = NODE_W - 26;

/** The words on a card: decided once, not once a frame. */
interface CardText {
  name: { lines: string[]; size: number };
  years: string;
}

function Card({ node, text, x, y, root, colour, named, readable, theme }: { node: TreeNode; text: CardText; x: number; y: number; root: boolean; colour: string; named: number; readable: boolean; theme: Theme }) {
  const two = text.name.lines.length > 1;
  const top = text.years ? (two ? 21 : 30) : two ? 31 : 40;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={NODE_W} height={NODE_H} rx={10} fill={node.hidden ? theme.hidden : theme.surface} stroke={root ? theme.accent : node.hidden ? theme.line : colour} strokeWidth={root ? 3.5 : 1.6} strokeDasharray={node.hidden ? "5 4" : undefined} />
      {node.person?.status ? <StatusBar status={node.person.status} height={NODE_H - 18} x={6} y={9} theme={theme} /> : null}
      {readable && named > 0 ? (
        <g opacity={named}>
          {text.name.lines.map((l, i) => (
            <text key={i} x={18} y={top + i * 18.5} fontSize={text.name.size} fontWeight={600} fill={node.hidden ? theme.muted : theme.ink}>
              {l}
            </text>
          ))}
          {text.years ? (
            <text x={18} y={two ? 59 : 51} fontSize={14} fill={theme.muted}>
              {text.years}
            </text>
          ) : null}
        </g>
      ) : null}
    </g>
  );
}

/**
 * A journey through the family (ADR-0051 §3): the camera rests on one couple and their children at a
 * time, close enough to read, travels on along the lines, and ends on the shape of the whole family.
 */
export function FamilyTree(props: RenderProps) {
  const data = props.data as FamilyTreePayload;
  const theme = themeOf(props.theme);
  const say = sayer(props);
  const frame = useCurrentFrame() - TITLE_FRAMES;
  const film = useMemo(() => {
    document.body.style.fontFamily = theme.fontBody; // names are measured in the letters they are drawn with
    const drawn = drawFamily(data);
    const plan = planFamily(drawn);
    const text = new Map<string, CardText>(
      data.nodes.map((n) => {
        const name = n.hidden ? say("private") : n.person?.name ?? say("not_recorded");
        return [n.id, { name: fitName(name, ROOM, [18, 17, 16]), years: n.person?.years ? clipText(n.person.years, ROOM, 14) : "" }];
      }),
    );
    return { ...drawn, plan, text, byId: new Map(data.nodes.map((n) => [n.id, n])), key: keyOf(data.edges, data.unions, (drawn.layout.ties ?? []).length > 0) };
    // the payload never changes during a film
    // eslint-disable-next-line
  }, []);
  const { layout, lines, routes, unitRoutes, single, plan } = film;
  const v = viewAt(plan, frame);
  const zoom = W / v.w;
  // a very wide family would close as a thin thread: its rows are drawn taller as the camera pulls back
  const tall = plan.still ? 1 : Math.min(8, Math.max(1, (0.38 * CHART_H) / ((layout.height * W) / plan.overview.w)));
  const back = interpolate(frame, [plan.overviewStart, plan.overviewArrive], [0, 1], clamp);
  const h = (v.w * CHART_H) / W / (1 + (tall - 1) * back ** 3);
  const [left, top] = [v.x - v.w / 2, v.y - h / 2];
  const onScreen = (x: number, y: number, w: number, ht: number) => x + w > left - 20 && x < left + v.w + 20 && y + ht > top - 20 && y < top + h + 20;
  // smaller than this, letters are only noise: a card becomes a plain block
  const readable = zoom * 16 >= 11;
  const thick = Math.max(1, 1.1 / zoom);
  const tint = (c: string) => (c === PATERNAL ? theme.paternal : c === MATERNAL ? theme.maternal : c === MARRIAGE || c === "#7c2d12" ? theme.marriage : theme.other[c] ?? c);
  const atEnd = interpolate(frame, [plan.overviewArrive - 10, plan.overviewArrive + 8], [0, 1], clamp);
  return (
    <Frame props={props} strip={film.key.length ? <LineKey items={film.key} say={say} theme={theme} /> : undefined}>
      {() => (
        <>
          <svg width={W} height={CHART_H} viewBox={`${left} ${top} ${v.w} ${h}`} preserveAspectRatio="none" role="img" aria-label={props.branding.title}>
            {single.filter(({ edge }) => [edge.source, edge.target].some((id) => { const n = layout.nodes.get(id)!; return onScreen(n.x, n.y, NODE_W, NODE_H); })).map(({ edge, key, route }) => (
              <path key={key} d={route?.d} fill="none" stroke={tint(lines.lineColour.get(edge.target) ?? "#9c8667")} strokeWidth={1.5 * thick} strokeDasharray={lineageDash(edge.lineage, edge.type)} />
            ))}
            <ConnectorLines layout={layout} lines={lines} routes={routes} unitRoutes={unitRoutes} detailed={readable} onScreen={onScreen} yearSize={10.5} married={(year) => say("married", { year })} thick={thick} paper={theme.background} tint={tint} />
            {[...layout.nodes.values()].filter((n) => onScreen(n.x, n.y, NODE_W, NODE_H)).map((n) => {
              const node = film.byId.get(n.node.id)!;
              const from = plan.named.get(node.id);
              const named = from === undefined ? 0 : interpolate(frame, [from, from + 9], [0, 1], clamp);
              return <Card key={node.id} node={node} text={film.text.get(node.id)!} x={n.x} y={n.y} root={node.id === layout.rootId} colour={node.partner ? theme.line : tint(lines.lineColour.get(node.id) ?? theme.line)} named={named} readable={readable} theme={theme} />;
            })}
          </svg>
          {!plan.still ? (
            <div style={{ position: "absolute", left: 0, right: 0, top: 22, textAlign: "center", opacity: atEnd }}>
              <div style={{ display: "inline-block", background: theme.surface, border: `1px solid ${theme.line}`, borderRadius: 12, padding: "10px 24px" }}>
                <div style={{ fontFamily: theme.fontDisplay, fontWeight: 600, fontSize: 34 }}>{counted(say, "people", data.nodes.length)}</div>
                {plan.summarised ? <div style={{ fontSize: 22, color: theme.muted, marginTop: 2 }}>{counted(say, "in_full_picture", plan.summarised)}</div> : null}
              </div>
            </div>
          ) : null}
        </>
      )}
    </Frame>
  );
}
