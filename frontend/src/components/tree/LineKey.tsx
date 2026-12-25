import { useTranslation } from "react-i18next";
import { MARRIAGE, MATERNAL, OTHER_FAMILIES, PATERNAL } from "../../lib/familyLines";

const KINDS = ["marriage", "father", "mother", "other"] as const;
const COLOUR = { marriage: MARRIAGE, father: PATERNAL, mother: MATERNAL, other: OTHER_FAMILIES[0] };

/** "Their parents": two linked boxes, grey while that family is closed and dark while it is open. */
export function FamilyGlyph({ open }: { open: boolean }) {
  const fill = open ? "#7c2d12" : "#a8a29e";
  return (
    <>
      <path d="M20,6 V17 M11,6 H29" stroke="#7c6a58" strokeWidth={1.5} />
      <rect width={16} height={11} rx={4} fill={fill} />
      <rect x={24} width={16} height={11} rx={4} fill={fill} />
    </>
  );
}

function Swatch({ kind }: { kind: (typeof KINDS)[number] }) {
  return (
    <>
      <path d="M0,8 H34" stroke={COLOUR[kind]} strokeWidth={kind === "marriage" ? 6 : 2.5} />
      {kind === "marriage" && <path d="M0,8 H34" stroke="#fffdf8" strokeWidth={2.5} />}
      {kind === "other" && <path d="M17,8 H34" stroke={OTHER_FAMILIES[1]} strokeWidth={2.5} />}
    </>
  );
}

/** What each kind of line means, always in sight below a family chart (ADR-0049). */
export function LineKey({ parentsControl = false }: { parentsControl?: boolean }) {
  const { t } = useTranslation();
  return (
    <ul aria-label={t("treeView.key.label")} data-line-key className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm print:hidden">
      {KINDS.map((kind) => (
        <li key={kind} className="inline-flex items-center gap-2">
          <svg width={34} height={16} aria-hidden>
            <Swatch kind={kind} />
          </svg>
          {t(`treeView.key.${kind}`)}
        </li>
      ))}
      {parentsControl && (
        <li className="inline-flex items-center gap-2">
          <svg width={40} height={17} aria-hidden>
            <FamilyGlyph open={false} />
          </svg>
          {t("treeView.key.parents")}
        </li>
      )}
    </ul>
  );
}

const COLUMN = 190;
export const KEY_WIDTH = COLUMN * KINDS.length + 80;
/** The same key inside the drawing, for a downloaded or printed chart. */
export function LineKeyDrawing({ x, y }: { x: number; y: number }) {
  const { t } = useTranslation();
  return (
    <g data-line-key transform={`translate(${x},${y})`}>
      {KINDS.map((kind, i) => (
        <g key={kind} transform={`translate(${i * COLUMN},0)`}>
          <Swatch kind={kind} />
          <text x={44} y={12} fontSize={13} fill="#3f3428">
            {t(`treeView.key.${kind}`)}
          </text>
        </g>
      ))}
    </g>
  );
}
