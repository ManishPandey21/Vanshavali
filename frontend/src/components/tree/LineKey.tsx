import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CircleHelp } from "lucide-react";
import { MARRIAGE, MARRIED_IN_STROKE, MATERNAL, OTHER_FAMILIES, PATERNAL, SEX_COLOUR, STATUS_COLOUR } from "../../lib/familyLines";
import { lineageDash } from "./FamilyConnectors";

const KINDS = ["marriage", "father", "mother", "other"] as const;
const COLOUR = { marriage: MARRIAGE, father: PATERNAL, mother: MATERNAL, other: OTHER_FAMILIES[0] };
const STATUSES = ["living", "deceased", "unknown"] as const;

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

/** The mark on the side of a card: solid = living, broken = passed away, outline = not known. */
function StatusSwatch({ status }: { status: (typeof STATUSES)[number] }) {
  const colour = STATUS_COLOUR[status];
  return (
    <>
      <rect x={0.5} y={0.5} width={19} height={19} rx={4} fill="#fff" stroke="#c9b79c" />
      {status === "living" && <rect x={1} y={3} width={5} height={14} rx={1.5} fill={colour} />}
      {status === "deceased" && <path d="M3.5,3 V17" stroke={colour} strokeWidth={5} strokeDasharray="4 2.5" />}
      {status === "unknown" && <rect x={1.5} y={3} width={4} height={14} rx={1.5} fill="none" stroke={colour} />}
    </>
  );
}

/** What each kind of line and each side mark means, always in sight below a family chart (ADR-0049, ADR-0050). */
export function LineKey({ parentsControl = false }: { parentsControl?: boolean }) {
  const { t } = useTranslation();
  const item = "inline-flex items-center gap-2";
  return (
    <ul aria-label={t("treeView.key.label")} data-line-key className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm print:hidden">
      {KINDS.map((kind) => (
        <li key={kind} className={item}>
          <svg width={34} height={16} aria-hidden className="shrink-0">
            <Swatch kind={kind} />
          </svg>
          {t(`treeView.key.${kind}`)}
        </li>
      ))}
      {STATUSES.map((s) => (
        <li key={s} className={item}>
          <svg width={20} height={20} aria-hidden className="shrink-0">
            <StatusSwatch status={s} />
          </svg>
          {t(`chart.status.${s}`)}
        </li>
      ))}
      {parentsControl && (
        <li className={item}>
          <svg width={40} height={17} aria-hidden className="shrink-0">
            <FamilyGlyph open={false} />
          </svg>
          {t("treeView.key.parents")}
        </li>
      )}
    </ul>
  );
}

const RUST = PATERNAL;
/** The rarer lines and signs, each drawn beside its few words. */
const SAMPLES: [string, JSX.Element][] = [
  ["adopted", <path key="a" d="M0,12 H40" stroke={RUST} strokeWidth={2} strokeDasharray={lineageDash("legal")} />],
  ["step", <path key="s" d="M0,12 H40" stroke={RUST} strokeWidth={2} strokeDasharray={lineageDash("social")} />],
  ["ritual", <path key="r" d="M0,12 H40" stroke={RUST} strokeWidth={2} strokeDasharray={lineageDash("ritual")} />],
  ["noMarriage", <path key="n" d="M8,12 H32 M20,12 V24" stroke={RUST} strokeWidth={2} fill="none" />],
  ["crossing", <path key="c" d="M20,0 V24 M0,14 H14 A6,6 0 0 1 26,14 H40" stroke={RUST} strokeWidth={2} fill="none" />],
  ["marriedIn", <rect key="m" x={2} y={3} width={36} height={18} rx={4} fill="#fffaf0" stroke={MARRIED_IN_STROKE} />],
  [
    "sex",
    <text key="x" x={2} y={18} fontSize={18} fontWeight={700}>
      <tspan fill={SEX_COLOUR.male}>♂</tspan> <tspan fill={SEX_COLOUR.female}>♀</tspan>
    </text>,
  ],
  [
    "fold",
    <g key="f">
      <circle cx={20} cy={12} r={10} fill="#fbe3d6" stroke="#b4441c" />
      <path d="M15,12 H25" stroke="#7c2d12" strokeWidth={2} />
    </g>,
  ],
  [
    "opened",
    <g key="o" transform="translate(0,4)">
      <FamilyGlyph open />
    </g>,
  ],
];

/** The rest of the legend, one tap away: drawn samples, and keyboard help only where there is a keyboard. */
export function MoreKey({ helpId, help }: { helpId: string; help: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="no-print">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="mt-1 inline-flex min-h-11 items-center gap-2 text-base text-kumkum-800 underline underline-offset-4">
        <CircleHelp className="size-5" aria-hidden />
        {t("treeView.legendToggle")}
      </button>
      <div id={id} hidden={!open} data-more-key>
        <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {SAMPLES.map(([k, drawing]) => (
            <li key={k} className="flex items-center gap-3">
              <svg width={40} height={24} aria-hidden className="shrink-0 overflow-visible">
                {drawing}
              </svg>
              {t(`chart.key.${k}`)}
            </li>
          ))}
        </ul>
        <p id={helpId} className="mt-3 hidden max-w-prose text-sm text-ink-muted any-pointer-fine:block">
          {help}
        </p>
      </div>
    </div>
  );
}

const COLUMN = 190;
export const KEY_WIDTH = COLUMN * KINDS.length + 80;
export const KEY_HEIGHT = 60;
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
      {STATUSES.map((s, i) => (
        <g key={s} transform={`translate(${i * COLUMN},28)`}>
          <StatusSwatch status={s} />
          <text x={44} y={15} fontSize={13} fill="#3f3428">
            {t(`chart.status.${s}`)}
          </text>
        </g>
      ))}
    </g>
  );
}
