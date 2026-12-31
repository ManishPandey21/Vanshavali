import { interpolate, useCurrentFrame } from "../stage";
import { useMemo } from "react";
import { ConnectorLines, lineageDash, partOf } from "@app/components/tree/ConnectorLines";
import { clipText, fitName, textWidth } from "@app/lib/cardText";
import { MARRIAGE, MATERNAL, PATERNAL } from "@app/lib/familyLines";
import { NODE_H, NODE_W } from "@app/lib/treeLayout";
import { Caption } from "../Caption";
import { DRAW, viewAt } from "../camera";
import { Frame } from "../components";
import { CHART_H, HEAD, W, drawFamily, kinRoute, planFamily } from "../family";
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

const RISE = 10;

function Card({ node, text, x, y, root, colour, shown, lit, role, readable, theme }: { node: TreeNode; text: CardText; x: number; y: number; root: boolean; colour: string; /** From 0 to 1 while the card appears. */ shown: number; /** On the way of the closing relationship. */ lit: number; role: string | null; readable: boolean; theme: Theme }) {
  const two = text.name.lines.length > 1;
  const top = text.years ? (two ? 21 : 30) : two ? 31 : 40;
  const tag = role ? Math.max(48, textWidth(role, 13, 600) + 20) : 0;
  return (
    <g transform={`translate(${x} ${y + (1 - shown) * RISE})`} opacity={shown}>
      <rect width={NODE_W} height={NODE_H} rx={10} fill={node.hidden ? theme.hidden : theme.surface} stroke={root ? theme.accent : node.hidden ? theme.line : colour} strokeWidth={root ? 3.5 : 1.6} strokeDasharray={node.hidden ? "5 4" : undefined} />
      {lit > 0 ? <rect width={NODE_W} height={NODE_H} rx={10} fill={theme.accent} fillOpacity={0.12 * lit} stroke={theme.accent} strokeOpacity={lit} strokeWidth={4} /> : null}
      {node.person?.status ? <StatusBar status={node.person.status} height={NODE_H - 18} x={6} y={9} theme={theme} /> : null}
      {readable ? (
        <>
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
          {role ? (
            <g transform={`translate(${NODE_W / 2 - tag / 2} -25)`}>
              <rect width={tag} height={20} rx={10} fill={theme.surface} stroke={theme.muted} />
              <text x={tag / 2} y={14.5} fontSize={13} fontWeight={600} textAnchor="middle" fill={theme.muted}>
                {role}
              </text>
            </g>
          ) : null}
        </>
      ) : null}
    </g>
  );
}

/**
 * The family grows on screen (ADR-0055): a couple, their marriage, the line down, their children. The
 * camera follows, close enough to read, then shows the whole family and one relationship in it.
 */
export function FamilyTree(props: RenderProps) {
  const data = props.data as FamilyTreePayload;
  const theme = themeOf(props.theme);
  const say = sayer(props);
  const frame = useCurrentFrame() - TITLE_FRAMES;
  const film = useMemo(() => {
    document.body.style.fontFamily = theme.fontBody; // names are measured in the letters they are drawn with
    const drawn = drawFamily(data);
    const plan = planFamily(drawn, data.kin?.path);
    const text = new Map<string, CardText>(
      data.nodes.map((n) => {
        const name = n.hidden ? say("private") : n.person?.name ?? say("not_recorded");
        return [n.id, { name: fitName(name, ROOM, [18, 17, 16]), years: n.person?.years ? clipText(n.person.years, ROOM, 14) : "" }];
      }),
    );
    const children = new Set(drawn.lines.units.flatMap((u) => u.children.map((c) => c.id)));
    // nothing is said about someone the film does not name
    const roles = new Map(data.nodes.map((n) => [n.id, children.has(n.id) && n.person?.id ? say(`role_${n.sex === "male" || n.sex === "female" ? n.sex : "other"}`) : null]));
    const order = [...plan.born].map(([id, at]) => ({ at, y: drawn.layout.nodes.get(id)!.y }));
    return { ...drawn, plan, text, roles, order, way: plan.kin ? kinRoute(drawn, data.kin!.path) : [], byId: new Map(data.nodes.map((n) => [n.id, n])), key: keyOf(data.edges, data.unions, (drawn.layout.ties ?? []).length > 0) };
    // the payload never changes during a film
    // eslint-disable-next-line
  }, []);
  const { layout, lines, routes, unitRoutes, single, plan } = film;
  const v = viewAt(plan, frame);
  const zoom = W / v.w;
  // a very wide family would close as a thin thread: its rows are drawn taller as the camera pulls back
  const tall = plan.still ? 1 : Math.min(8, Math.max(1, (0.38 * CHART_H) / ((layout.height * W) / plan.overview.w)));
  const nearer = plan.kin && plan.kin.view !== plan.overview ? interpolate(frame, [plan.kin.start, plan.kin.arrive], [0, 1], clamp) : 0;
  const back = (plan.still ? 0 : interpolate(frame, [plan.overviewStart, plan.overviewArrive], [0, 1], clamp)) * (1 - nearer);
  const h = (v.w * CHART_H) / W / (1 + (tall - 1) * back ** 3);
  const [left, top] = [v.x - v.w / 2, v.y - h / 2];
  const onScreen = (x: number, y: number, w: number, ht: number) => x + w > left - 20 && x < left + v.w + 20 && y + ht > top - 20 && y < top + h + 30;
  // smaller than this, letters are only noise: a card becomes a plain block
  const readable = zoom * 16 >= 9.5;
  const thick = Math.max(1, 1.1 / zoom);
  const tint = (c: string) => (c === PATERNAL ? theme.paternal : c === MATERNAL ? theme.maternal : c === MARRIAGE || c === "#7c2d12" ? theme.marriage : theme.other[c] ?? c);
  const since = (from: number | undefined, long: number) => (from === undefined ? 0 : interpolate(frame, [from, from + long], [0, 1], clamp));
  const born = (id: string) => plan.born.get(id)!;
  const growth = {
    trunk: (unit: string) => since(plan.trunk.get(unit), DRAW.trunk),
    child: (unit: string, child: string) => since(plan.child.get(`${unit}|${child}`), DRAW.child),
    couple: (a: string, b: string) => since(Math.max(born(a), born(b)) + DRAW.card, DRAW.couple),
  };
  const here = film.order.filter((o) => o.at <= frame);
  const atEnd = interpolate(frame, [plan.overviewArrive - 10, plan.overviewArrive + 8], [0, 1], clamp) * (1 - nearer);
  const closing = plan.kin ? frame - plan.kin.arrive : -1;
  const traced = interpolate(closing, [0, 36], [0, 1], clamp);
  const kinAt = (id: string) => data.kin?.path.indexOf(id) ?? -1;
  return (
    <Frame props={props} strip={film.key.length ? <LineKey items={film.key} say={say} theme={theme} /> : undefined}>
      {() => (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: HEAD, padding: "0 28px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24, borderBottom: `1px solid ${theme.line}` }}>
            <span style={{ fontFamily: theme.fontDisplay, fontWeight: 600, fontSize: 27, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", lineHeight: 1.5 }}>{props.branding.title}</span>
            {here.length ? (
              <span style={{ fontSize: 22, color: theme.muted, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                {counted(say, "people", here.length)} · {counted(say, "generations", new Set(here.map((o) => o.y)).size)}
              </span>
            ) : null}
          </div>
          <svg style={{ position: "absolute", top: HEAD, left: 0 }} width={W} height={CHART_H} viewBox={`${left} ${top} ${v.w} ${h}`} preserveAspectRatio="none" role="img" aria-label={props.branding.title}>
            {single.filter(({ edge }) => [edge.source, edge.target].some((id) => { const n = layout.nodes.get(id)!; return onScreen(n.x, n.y, NODE_W, NODE_H); })).map(({ edge, key, route }) => (
              <path key={key} d={route?.d} opacity={since(Math.max(born(edge.source), born(edge.target)) + DRAW.card, DRAW.couple)} fill="none" stroke={tint(lines.lineColour.get(edge.target) ?? "#9c8667")} strokeWidth={1.5 * thick} strokeDasharray={lineageDash(edge.lineage, edge.type)} />
            ))}
            <ConnectorLines layout={layout} lines={lines} routes={routes} unitRoutes={unitRoutes} detailed={readable} onScreen={onScreen} yearSize={10.5} married={(year) => say("married", { year })} thick={thick} paper={theme.background} tint={tint} growth={growth} />
            {traced > 0 && film.way.length > 1 ? <path d={partOf(film.way, traced)} fill="none" stroke={theme.accent} strokeWidth={5.5 * thick} strokeLinejoin="round" strokeLinecap="round" /> : null}
            {[...layout.nodes.values()].filter((n) => frame >= born(n.node.id) && onScreen(n.x, n.y, NODE_W, NODE_H)).map((n) => {
              const node = film.byId.get(n.node.id)!;
              const step = kinAt(node.id);
              // each card on the way lights up as the line reaches it
              const lit = step < 0 || closing < 0 ? 0 : interpolate(closing, [(36 * step) / (data.kin!.path.length - 1), (36 * step) / (data.kin!.path.length - 1) + 8], [0, 1], clamp);
              return <Card key={node.id} node={node} text={film.text.get(node.id)!} x={n.x} y={n.y} root={node.id === layout.rootId} colour={node.partner ? theme.line : tint(lines.lineColour.get(node.id) ?? theme.line)} shown={since(born(node.id), DRAW.card)} lit={lit} role={film.roles.get(node.id) ?? null} readable={readable} theme={theme} />;
            })}
          </svg>
          {plan.summarised ? (
            <div style={{ position: "absolute", left: 0, right: 0, top: HEAD + 16, textAlign: "center", opacity: atEnd }}>
              <div style={{ display: "inline-block", background: theme.surface, border: `1px solid ${theme.line}`, borderRadius: 12, padding: "8px 22px", fontSize: 22, color: theme.muted }}>{counted(say, "in_full_picture", plan.summarised)}</div>
            </div>
          ) : null}
          {data.kin && plan.kin ? <Caption text={data.kin.caption} at={closing} theme={theme} place={{ bottom: 58 }} /> : null}
        </>
      )}
    </Frame>
  );
}
