import { memo, useId } from "react";
import { useTranslation } from "react-i18next";
import type { GraphNode, PersonSummary } from "../../api/types";
import { usePersonContext, useThumbnail } from "../../api/hooks/home";
import { clipText, fitName, textWidth } from "../../lib/cardText";
import { lifespan } from "../../lib/dates";
import { MARRIED_IN_STROKE, NEUTRAL_SEX_COLOUR, SEX_COLOUR, statusColour } from "../../lib/familyLines";
import { relationText } from "../../lib/kinship";
import { useOptionalTreeId } from "../../lib/tree-context";
import { NODE_H, NODE_W } from "../../lib/treeLayout";
import { initials } from "../person/PersonAvatar";
import { FamilyGlyph } from "./LineKey";

/** The one family card in its three sizes (ADR-0050 §1): the closer the reader, the more it says. */
export type CardSize = "full" | "compact" | "name" | "dot";
export const SEX_MARK: Record<string, string> = { male: "♂", female: "♀" };
const INK = "#231a12";
const MUTED = "#5c4b3b";
const NOTHING: readonly number[] = [];

export interface CardActions {
  ref: (id: string, el: SVGGElement | null) => void;
  focus: (id: string) => void;
  key: (e: React.KeyboardEvent, id: string) => void;
  press: (id: string, personId: string | null) => void;
  toggle: (id: string) => void;
  toggleFamily: (id: string) => void;
}

/** The single mark for living or passed away. Its shape says it as well as its colour (WCAG 1.4.1). */
export function StatusMark({ status, height = NODE_H - 16, width = 5 }: { status: PersonSummary["profile_status"]; height?: number; width?: number }) {
  const colour = statusColour(status);
  if (status === "living") return <rect data-status="living" width={width} height={height} rx={2} fill={colour} />;
  if (status === "deceased") return <line data-status="deceased" x1={width / 2} y1={0} x2={width / 2} y2={height} stroke={colour} strokeWidth={width} strokeDasharray="6 4" />;
  return <rect data-status="unknown" x={0.5} width={width - 1} height={height} rx={2} fill="none" stroke={colour} />;
}

export const ChartCard = memo(function ChartCard({
  node,
  x,
  y,
  size,
  act,
  person: p,
  root,
  you,
  selected,
  focusable,
  marriedIn,
  colour,
  role,
  married = NOTHING,
  family,
  familyRight,
  foldId,
  folded: closed,
  foldTop,
  hiddenBelow,
  askRelation,
  bare,
  reach,
  generation,
}: {
  node: GraphNode;
  person: PersonSummary | null | undefined;
  x: number;
  y: number;
  size: CardSize;
  act: CardActions;
  root: boolean;
  you: boolean;
  selected: boolean;
  /** The one card Tab lands on. */
  focusable: boolean;
  marriedIn: boolean;
  /** The colour of the family they were born into (ADR-0049). */
  colour: string | undefined;
  /** "Son" / "Daughter" on the line from their parents. */
  role: boolean;
  /** Recorded marriage years, so the year above a ring is also in the name. */
  married?: readonly number[];
  family: "show" | "hide" | null;
  familyRight: boolean;
  /** The card holding the fold control of the children they have, and whether it is folded. */
  foldId: string | undefined;
  folded: boolean;
  foldTop: boolean;
  hiddenBelow: number;
  /** Ask what they are to the reader; only for cards in view, after the chart is drawn. */
  askRelation: boolean;
  /** An export or a printout: no controls. */
  bare: boolean;
  /** Drawing units to a screen pixel, at least 1. */
  reach: number;
  /** Counted from the oldest row drawn, which is 1. */
  generation: number;
}) {
  const { t, i18n } = useTranslation();
  const treeId = useOptionalTreeId() ?? "";
  const context = usePersonContext(treeId, askRelation && p ? p.id : null, i18n.language);
  const relation = you ? null : relationText(context.data?.relation, i18n.language);
  const id = node.id;
  const years = p ? (lifespan(p, t) ?? "") : "";
  const sex = p?.sex_at_birth ?? null;
  const sexColour = (sex && SEX_COLOUR[sex]) || NEUTRAL_SEX_COLOUR;
  const full = size === "full";
  const roleText = role && p && size !== "dot" ? t(`treeView.childRole.${sex === "male" || sex === "female" ? sex : "other"}`) : null;
  // further out the small labels are larger too, like the words on the card
  const tag = full ? 11 : size === "name" ? 22 : 16;
  const tagH = full ? 18 : tag + 6;
  const roleW = roleText ? Math.max(48, textWidth(roleText, tag, 600) + 20) : 0;
  const youW = Math.max(40, textWidth(t("treeView.you"), tag, 700) + 16);
  const nee = p?.birth_surname ? t("treeView.nee", { surname: p.birth_surname }) : null;
  const folded = hiddenBelow > 0 ? t("treeView.collapsedCount", { count: hiddenBelow }) : null;

  // everything the card shows by colour, shape or a sign is also in its accessible name
  const extras = p
    ? [
        relation && (relation.plain ? `${relation.word} · ${relation.plain}` : relation.word),
        sex && sex !== "unknown" ? t(`enum.sex.${sex}`) : null,
        p.profile_status !== "unknown" ? t(`enum.profileStatus.${p.profile_status}`) : null,
        p.is_minor ? t("person.badge.minor") : null,
        p.is_protected ? t("person.badge.protected") : null,
        nee,
        ...married.map((year) => t("treeView.marriedInYear", { year })),
      ].filter(Boolean)
    : [];
  const label =
    (p
      ? t("treeView.nodeLabel", { name: p.display_name, years: years || t("treeView.datesUnknown"), generation })
      : t("treeView.hiddenNodeLabel", { generation })) +
    (node.partner ? ` ${t("treeView.partnerNode")}.` : "") +
    (extras.length ? ` ${extras.join(", ")}.` : "") +
    (you ? ` ${t("treeView.youLabel")}.` : "") +
    (family ? ` ${t(family === "show" ? "treeView.branch.keyShow" : "treeView.branch.keyHide")}` : "");

  const status = p?.profile_status ?? "unknown";
  const paper = !p ? "#f5f5f4" : root ? "#fdf3ee" : marriedIn ? "#fffaf0" : "#ffffff";
  return (
    <g
      data-node
      data-id={id}
      data-person={p?.id}
      data-size={size}
      ref={(el) => act.ref(id, el)}
      transform={`translate(${x},${y})`}
      tabIndex={focusable ? 0 : -1}
      role="button"
      aria-label={label}
      aria-expanded={foldId ? !closed : undefined}
      className="group cursor-pointer outline-none"
      onFocus={() => act.focus(id)}
      onKeyDown={(e) => act.key(e, id)}
      onClick={() => act.press(id, p?.id ?? null)}
    >
      <rect
        width={NODE_W}
        height={NODE_H}
        rx={10}
        // far out the card is a dot: only living, passed away or not known can still be told apart
        fill={size !== "dot" || !p || status === "unknown" ? paper : statusColour(status)}
        fillOpacity={size === "dot" && status === "deceased" ? 0.55 : undefined}
        stroke={selected ? "#d99a0b" : root ? "#9a3412" : !p ? "#8a7f78" : marriedIn ? MARRIED_IN_STROKE : (colour ?? MARRIED_IN_STROKE) /* all ≥ 3:1 on white (1.4.11) */}
        strokeWidth={(selected ? 3 : root ? 2 : marriedIn ? 1 : 1.5) * (size === "dot" ? 2.5 : 1)}
        strokeDasharray={p ? undefined : "4 3"}
      />
      <rect data-focus-ring x={-6} y={-6} width={NODE_W + 12} height={NODE_H + 12} rx={15} fill="none" strokeWidth={3} vectorEffect="non-scaling-stroke" className="stroke-ink opacity-0 group-focus-visible:opacity-100" />
      {p && size !== "dot" && (
        <g transform="translate(0,8)">
          <StatusMark status={status} width={full ? 5 : 8} />
        </g>
      )}
      {roleText && (
        // "Son" / "Daughter" on the line down from the parents (ADR-0037)
        <g data-role transform={`translate(${Math.min(NODE_W / 2 - roleW / 2, you ? NODE_W - youW - 8 - roleW : NODE_W)},${-6 - tagH})`} aria-hidden>
          <rect width={roleW} height={tagH} rx={tagH / 2} fill="#fff" stroke={colour ?? MARRIED_IN_STROKE} />
          <text x={roleW / 2} y={tagH / 2 + tag * 0.36} fontSize={tag} fontWeight={600} textAnchor="middle" fill={MUTED}>
            {roleText}
          </text>
        </g>
      )}
      {full && p && <Portrait person={p} />}
      {size !== "dot" && <Words {...{ p, full, nameOnly: size === "name", relation, years, nee, folded, marriedIn, colour, sexColour, foldTop, fold: !!foldId && !bare }} />}
      {you && size !== "dot" && (
        <g transform={`translate(${NODE_W - youW - 4},${8 - tagH})`} aria-hidden>
          <rect width={youW} height={tagH + 2} rx={tagH / 2 + 1} fill="#9a3412" />
          <text x={youW / 2} y={tagH / 2 + 1 + tag * 0.36} fontSize={tag} fontWeight={700} textAnchor="middle" fill="#fff">
            {t("treeView.you")}
          </text>
        </g>
      )}
      {family && p && !bare && (
        // the family control (ADR-0040): two small linked boxes for "their parents", above the card,
        // on the outer corner of a couple: left for the one on the left, right for the other
        <g
          data-family={family}
          transform={`translate(${familyRight ? NODE_W - 52 : 12},-17)`}
          onClick={(e) => {
            e.stopPropagation();
            act.toggleFamily(id);
          }}
          aria-hidden
          className="cursor-pointer"
        >
          <title>{t(family === "show" ? "treeView.branch.show" : "treeView.branch.hide", { name: p.display_name })}</title>
          {/* a fingertip's room around the small glyph: 44 px on screen, upwards and to the sides, not over the name */}
          <rect data-hit x={20 - Math.max(24, 22 * reach)} y={18 - Math.max(24, 44 * reach)} width={Math.max(48, 44 * reach)} height={Math.max(24, 44 * reach)} fill="transparent" />
          <FamilyGlyph open={family === "hide"} />
        </g>
      )}
      {foldId && !bare && (
        <g
          transform={`translate(${NODE_W - 28},${foldTop ? 4 : NODE_H - 28})`}
          onClick={(e) => {
            e.stopPropagation();
            act.toggle(foldId);
          }}
          aria-hidden
          data-fold
        >
          {/* 44 px on screen in every zoom, mostly outside the card: 14 px towards the name, 30 px away from it */}
          <rect data-hit x={12 - 14 * reach} y={12 - (foldTop ? 30 : 14) * reach} width={14 * reach + Math.min(38, 30 * reach)} height={44 * reach} fill="transparent" />
          <rect width={24} height={24} rx={12} fill="#fbe3d6" stroke="#b4441c" />
          <text x={12} y={17} fontSize={15} textAnchor="middle" fill="#7c2d12">
            {closed ? "+" : "−"}
          </text>
        </g>
      )}
    </g>
  );
});

type Row = { text: string; size: number; weight?: number; fill: string; height: number; lang?: string; nee?: boolean; sign?: boolean; tail?: string };

/** Name, what they are to the reader, years: as many rows as the card holds, centred in it. */
function Words({ p, full, nameOnly, relation, years, nee, folded, marriedIn, colour, sexColour, fold, foldTop }: {
  p: PersonSummary | null | undefined;
  full: boolean;
  /** Further out a small family's cards carry the name alone, in larger letters. */
  nameOnly: boolean;
  relation: ReturnType<typeof relationText>;
  years: string;
  nee: string | null;
  folded: string | null;
  marriedIn: boolean;
  colour: string | undefined;
  sexColour: string;
  fold: boolean;
  foldTop: boolean;
}) {
  const { t, i18n } = useTranslation();
  const left = full && p ? 55 : 16;
  const room = NODE_W - left - 8;
  const beside = fold ? room - 24 : room; // a row that shares its height with the fold control
  if (!p)
    return (
      <text x={14} y={NODE_H / 2 + 5} fontSize={full ? 14 : 20} fontStyle="italic" fill="#57534e">
        {clipText(t("person.privatePerson"), NODE_W - 24, full ? 14 : 20)}
      </text>
    );
  const name = fitName(p.display_name, foldTop || nameOnly ? beside : room, full ? [14.5, 13.5, 12.5] : nameOnly ? [28, 25, 22.5] : [22, 20, 18]);
  const word = relation && !nameOnly ? relation.word : null;
  if (!full && !nameOnly && name.lines.length > 1 && (word || years)) name.size = Math.min(name.size, 18); // room for the row below
  const rows: Row[] = name.lines.map((text) => ({ text, size: name.size, weight: 600, fill: INK, height: name.size + 2.5 }));
  const small = full ? 12 : 16;
  const said = relation && (relation.plain && textWidth(`${relation.word} · ${relation.plain}`, small, 500) <= beside ? `${relation.word} · ${relation.plain}` : relation.word);
  const upper = said && !/\p{Lu}/u.test(said[0]) ? said[0].toLocaleUpperCase(i18n.language) + said.slice(1) : said;
  const third = !full && name.lines.length === 1; // relation and years each have a row of their own
  const shown = upper && !full && !third && years && textWidth(`${relation!.word} · ${years}`, small, 500) <= beside ? `${upper.slice(0, relation!.word.length)} · ${years}` : upper;
  const spare = (n: number) => rows.reduce((h, r) => h + r.height, 0) + n <= NODE_H - 6;
  const sign = p.sex_at_birth ? SEX_MARK[p.sex_at_birth] : undefined;
  if (shown && !nameOnly) rows.push({ text: clipText(shown, beside, small, 500), size: small, weight: 500, fill: "#7c2d12", height: small + 2.5, lang: relation!.wordLang });
  if (full) {
    const life = `${years || t("treeView.datesUnknown")}${p.is_minor ? ` · ${t("person.badge.minor")}` : ""}${p.is_protected ? " · 🔒" : ""}`;
    // the years are never cut while they can be whole without the sign of sex, or a little smaller
    const marked = !!sign && textWidth(life, 11.5) + 13 <= beside;
    const size = [11.5, 11, 10.5, 10].find((n) => textWidth(life, n) <= beside) ?? 10;
    const line = clipText(life, beside, size);
    const extra = folded ?? nee;
    const inline = !!extra && !spare(28) && textWidth(`${line} · ${extra}`, size) + (marked ? 13 : 0) <= beside;
    rows.push({ text: line, size, fill: MUTED, height: 14, sign: marked, tail: inline ? extra! : undefined });
    if (extra && !inline && spare(13)) rows.push({ text: clipText(extra, beside, 11), size: 11, fill: folded ? "#9a3412" : marriedIn ? "#6b5d4d" : (colour ?? "#6b5d4d"), height: 13, nee: !folded });
  } else if (!nameOnly && (third || !word) && years && spare(small + 2)) rows.push({ text: clipText(years, beside, small), size: small, fill: MUTED, height: small + 2.5 });
  let at = (NODE_H - rows.reduce((h, r) => h + r.height, 0)) / 2;
  return (
    <>
      {rows.map((r, i) => {
        const base = at + r.size * 0.92;
        at += r.height;
        return (
          <text key={i} x={left} y={base} fontSize={r.size} fontWeight={r.weight} fill={r.fill} lang={r.lang} data-nee={r.nee || undefined} data-relation={r.lang ? true : undefined} fontStyle={r.nee ? "italic" : undefined}>
            {r.sign && sign && (
              <tspan fill={sexColour} fontWeight={700}>
                {`${sign} `}
              </tspan>
            )}
            {r.text}
            {r.tail && (
              <>
                {" · "}
                <tspan data-nee={folded ? undefined : true}>{r.tail}</tspan>
              </>
            )}
          </text>
        );
      })}
    </>
  );
}

const CX = 31;
const R = 17;
/** Their photo in a circle, or their initials until there is one. */
function Portrait({ person }: { person: PersonSummary }) {
  const treeId = useOptionalTreeId();
  const thumb = useThumbnail(treeId ?? "", treeId ? person.portrait_document_id : null);
  const clip = useId();
  return (
    <g aria-hidden data-portrait>
      <circle cx={CX} cy={NODE_H / 2} r={R} fill="#efe6d8" />
      {thumb.data ? (
        <>
          <clipPath id={clip}>
            <circle cx={CX} cy={NODE_H / 2} r={R} />
          </clipPath>
          <image href={thumb.data} x={CX - R} y={NODE_H / 2 - R} width={R * 2} height={R * 2} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clip})`} />
        </>
      ) : (
        <text x={CX} y={NODE_H / 2 + 4.5} fontSize={13} fontWeight={600} textAnchor="middle" fill="#5c4b3b">
          {initials(person.display_name)}
        </text>
      )}
    </g>
  );
}
