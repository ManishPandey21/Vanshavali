import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { GenealogicalDate, GraphOut } from "../../api/types";
import { posterGenerations, posterSlots, type PosterPerson } from "../../lib/cards";
import { bookPages, registerParts, type BookPage, type Listed } from "../../lib/bookPages";
import { formatDate, formatDay } from "../../lib/dates";
import type { BookChapter } from "../../lib/familyBook";
import { nameList } from "../../lib/story";
import { PersonAvatar } from "../person/PersonAvatar";
import { Spinner } from "../ui/feedback";
import corner from "../../assets/keepsake/book/corner.svg";
import flower from "../../assets/keepsake/book/flower.svg";
import pattern from "../../assets/keepsake/book/pattern.svg";
import swash from "../../assets/keepsake/book/swash.svg";
import goldTree from "../../assets/keepsake/book/tree-gold.webp";
import greenTree from "../../assets/keepsake/book/tree-green.webp";
import "@fontsource/noto-serif/400.css";
import "@fontsource/noto-serif-devanagari/400.css";
import { FAN_FACES } from "../../lib/colourFan";
import { fanFaces } from "../../lib/colourFanCanvas";
import { ColourFan } from "./ColourFan";
import "./book.css";

/** Height for the people on one page, in millimetres: the body of the sheet, less a little for rounding. */
const ROOM = 211;
const u = (n: number) => `calc(var(--u) * ${n})`;
const sheetId = (page: number) => `book-page-${page}`;
/** Wide capitals suit Latin letters only: in Indic scripts they would pull joined letters apart. */
const caps = (s: string) => (/^[\p{Script=Latin}\p{N}\p{P}\s]+$/u.test(s) ? "bk-latin" : "");
/** A size at which the longest word and the whole name fit, in millimetres. */
const fit = (s: string, most: number, width: number, rows: number) => {
  const longest = Math.max(...s.split(/\s+/).map((w) => w.length), (s.length * 1.15) / rows);
  return Math.min(most, width / (longest * 0.58));
};

interface Props {
  graph: GraphOut;
  chapters: BookChapter[];
  edition: "ivory" | "gold" | "colour";
  title: string;
}

/**
 * The family book as finished sheets: cover, contents, charts of the ancestors, everybody by
 * generation, an index of names and pages to fill in by hand. The people are first laid out unseen,
 * to learn how many fit on a sheet; only then are pages numbered.
 */
export function PaintedBook({ graph, chapters, edition, title }: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const parts = useMemo(() => registerParts(chapters, language), [chapters, language]);
  const slots = useMemo(() => posterSlots(graph, t("cards.someone"), 9), [graph, t]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    // the names must be measured in their own letters, not in a stand-in
    const words = JSON.stringify(parts.map((p) => p.entries.map((e) => e.person.display_name)));
    const root = getComputedStyle(document.documentElement);
    const faces = ["--font-display", "--font-sans"].flatMap((f) => ["400", "700"].map((w) => `${w} 16px ${root.getPropertyValue(f)}`));
    Promise.all([fanFaces(words + title), ...faces.map((f) => document.fonts.load(f, words).catch(() => []))]).then(() => on && setReady(true));
    return () => {
      on = false;
    };
  }, [parts, title]);
  const sample = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<{ parts: typeof parts; heights: number[][] } | null>(null);
  useLayoutEffect(() => {
    const el = sample.current;
    if (!ready || !el) return;
    const millimetre = el.offsetWidth / 210;
    const all = [...el.querySelectorAll<HTMLElement>(".bk-entry")].map((e) => e.getBoundingClientRect().height / millimetre);
    let at = 0;
    setMeasured({ parts, heights: parts.map((p) => all.slice(at, (at += p.entries.length))) });
  }, [ready, parts]);
  const pages = useMemo(() => (measured?.parts === parts ? bookPages(slots, parts, measured.heights, ROOM, language, edition === "colour") : null), [measured, parts, slots, language, edition]);

  if (!pages)
    return (
      <>
        <Spinner />
        <div className="bk-measure" aria-hidden>
          <div ref={sample} className="bk-sheet">
            <div className="bk-rows" style={{ marginInline: u(22) }}>
              {parts.flatMap((p) => p.entries.map((e) => <Entry key={e.person.id} entry={e} tag={p.from !== p.to} />))}
            </div>
          </div>
        </div>
      </>
    );
  const generations = t("keepsake.bookPage.generations", { count: chapters.length });
  const people = t("keepsake.bookPage.people", { count: chapters.reduce((n, c) => n + c.entries.length, 0) });
  const today = formatDay(new Date().toLocaleDateString("en-CA"), language);
  const index = pages.findIndex((p) => p.kind === "index") + 1;
  return (
    <article className={`${edition === "colour" ? "bk-colour " : ""}bk-pages mx-auto grid max-w-3xl gap-6`} aria-label={t("keepsake.book")}>
      {pages.map((page, i) => {
        const n = i + 1;
        const inside = (heading: string, lead: ReactNode, body: ReactNode) => (
          <Inside family={title} heading={heading} lead={lead} n={n} index={index}>
            {body}
          </Inside>
        );
        return (
          <div key={n} className="bk-frame">
            <section id={sheetId(n)} tabIndex={-1} aria-label={t("keepsake.bookPage.page", { n })} className={`bk-sheet bk-screen scroll-mt-24 outline-none ${page.kind === "back" ? "bk-back" : page.kind === "cover" ? `bk-cover bk-cover-${edition}` : ""}`}>
              {page.kind === "cover" ? (
                edition === "colour" ? (
                  <ColourCover title={title} line={`${generations} · ${people}`} day={today} slots={slots} />
                ) : edition === "gold" ? (
                  <GoldCover title={title} line={`${generations} · ${today}`} />
                ) : (
                  <IvoryCover title={title} line={`${generations} · ${people}`} day={today} />
                )
              ) : page.kind === "contents" ? (
                inside(t("keepsake.bookPage.contents"), t("keepsake.bookPage.contentsLead"), <Contents pages={pages} day={today} />)
              ) : page.kind === "chart" ? (
                inside(t("keepsake.bookPage.chartOf", { name: page.name }), t("keepsake.bookPage.generations", { count: page.tree.generations }), <Chart page={page} />)
              ) : page.kind === "circle" ? (
                inside(
                  t("keepsake.bookPage.chartOf", { name: page.name }),
                  t("keepsake.bookPage.generations", { count: posterGenerations(page.slots.length) }),
                  <div className="bk-circle">
                    <ColourFan kind="circle" slots={page.slots} rings={page.rings} label={t("keepsake.bookPage.chartOf", { name: page.name })} />
                    {page.lines.slice(0, 3).map((l) => (
                      <p key={l.of}>
                        <span className={caps(l.of)}>{t(`keepsake.beyond.${l.as}`, { name: l.of })}</span>
                        {l.steps.join(" → ")}
                      </p>
                    ))}
                  </div>,
                )
              ) : page.kind === "register" ? (
                inside(
                  partName(t, page),
                  <>
                    {t("keepsake.bookPage.people", { count: page.people })}
                    {page.entries.length > 1 && page.entries.length < page.people && ` · ${t("keepsake.bookPage.range", { from: page.entries[0]!.person.display_name, to: page.entries[page.entries.length - 1]!.person.display_name })}`}
                  </>,
                  <div className="bk-body">
                    <div className={`bk-rows ${page.full ? "bk-full" : ""}`}>
                      {page.entries.map((e) => (
                        <Entry key={e.person.id} entry={e} tag={page.from !== page.to} />
                      ))}
                    </div>
                  </div>,
                )
              ) : page.kind === "index" ? (
                inside(
                  t("keepsake.bookPage.index"),
                  page.rows.length > 1 && t("keepsake.bookPage.range", { from: page.rows[0]!.name, to: page.rows[page.rows.length - 1]!.name }),
                  <div className="bk-body bk-index">
                    {page.rows.map((r, k) => (
                      <a key={k} href={`#${sheetId(r.page)}`}>
                        <span>
                          {r.name}
                          {r.also && ` (${r.also})`}
                        </span>
                        <span>{r.page}</span>
                      </a>
                    ))}
                  </div>,
                )
              ) : page.kind === "fan" ? (
                inside(t("keepsake.bookPage.fan"), t("keepsake.bookPage.fanHint"), edition === "colour" ? <BlankColourFan /> : <BlankFan />)
              ) : page.kind === "memory" ? (
                inside(
                  t("keepsake.bookPage.memory"),
                  t("keepsake.bookPage.memoryHint"),
                  <div className="bk-body">
                    {Array.from({ length: 17 }, (_, k) => (
                      <div key={k} className="bk-lines" />
                    ))}
                    <div className="bk-sign">
                      <span>{t("keepsake.bookPage.recordedBy")}</span>
                      <i />
                      <span>{t("keepsake.bookPage.date")}</span>
                      <i />
                    </div>
                  </div>,
                )
              ) : (
                <>
                  {edition === "colour" ? (
                    <div className="absolute" style={{ width: u(112), left: u(49), top: u(96) }}>
                      <ColourFan kind="half" slots={[]} rings={5} bare="emblem" />
                    </div>
                  ) : (
                    <img src={greenTree} alt="" className="absolute" style={{ width: u(112), left: u(49), top: u(78) }} />
                  )}
                  <p className="absolute inset-x-0" style={{ top: u(186), marginInline: u(24), fontSize: u(fit(title, 11, 150, 1.6)) }}>
                    {title}
                  </p>
                  <p className="absolute inset-x-0" style={{ top: u(212), fontSize: u(5) }}>
                    {generations}
                  </p>
                  <p className={`absolute inset-x-0 ${caps(t("keepsake.bookPage.brand"))}`} style={{ top: u(262), fontSize: u(3) }}>
                    {t("keepsake.bookPage.brand")}
                  </p>
                </>
              )}
              {edition === "colour" ? <div className="bk-border" /> : <Border />}
            </section>
          </div>
        );
      })}
    </article>
  );
}

type T = ReturnType<typeof useTranslation>["t"];
function partName(t: T, p: { from: number; to: number }) {
  if (p.from !== p.to) return t("keepsake.bookPage.generationSpan", p);
  return p.from <= 10 ? t(`keepsake.bookPage.ordinals.${p.from}`) : t("keepsake.generation", { n: p.from });
}

function Border() {
  return (
    <>
      <div className="bk-border" />
      {(["scale(1,-1)", "scale(-1,-1)", "none", "scale(-1,1)"] as const).map((transform, i) => (
        <img key={i} src={corner} alt="" className="bk-corner" style={{ transform, [i % 2 ? "right" : "left"]: u(6.2), [i < 2 ? "top" : "bottom"]: u(6.2) }} />
      ))}
    </>
  );
}

function Inside({ family, heading, lead, n, index, children }: { family: string; heading: string; lead: ReactNode; n: number; index: number; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      <p className={`bk-head ${caps(family)}`}>{family}</p>
      <h3 className={`bk-title ${heading.length > 32 ? "bk-title-long" : ""}`}>{heading}</h3>
      {lead && <p className="bk-lead">{lead}</p>}
      <div className="bk-rule">
        <img src={flower} alt="" />
      </div>
      {children}
      <div className="bk-foot">
        <a href={`#${sheetId(2)}`}>{t("keepsake.bookPage.toContents")}</a>
        <span>{n}</span>
        <a href={`#${sheetId(index)}`}>{t("keepsake.bookPage.toIndex")}</a>
      </div>
    </>
  );
}

function IvoryCover({ title, line, day }: { title: string; line: string; day: string }) {
  const { t } = useTranslation();
  const words = title.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop() : null;
  const size = u(fit(title, 23, 150, 1.7));
  return (
    <>
      <p className={caps(t("keepsake.bookPage.brand"))} style={{ paddingTop: u(30), fontSize: u(4), color: "#80591d", fontWeight: 600 }}>
        {t("keepsake.bookPage.brand")}
      </p>
      <h3 style={{ fontSize: size }}>
        {words.join(" ")} {last && <b>{last}</b>}
      </h3>
      <img src={greenTree} alt="" className="absolute" style={{ width: u(147), left: u(31.5), top: u(116) }} />
      <p className="absolute inset-x-0" style={{ top: u(249), fontSize: u(5.6) }}>
        {line}
      </p>
      <p className="absolute inset-x-0" style={{ top: u(263), fontSize: u(3.6), color: "#80591d" }}>
        {day}
      </p>
    </>
  );
}

function GoldCover({ title, line }: { title: string; line: string }) {
  const { t } = useTranslation();
  return (
    <>
      {/* a drawn pattern and not a CSS background, which many print windows leave out */}
      <svg className="bk-pattern" viewBox="0 0 210 297" preserveAspectRatio="none" aria-hidden>
        <defs>
          <pattern id="bk-gold" width="21.13" height="23.25" patternUnits="userSpaceOnUse">
            <image href={pattern} width="21.13" height="23.25" />
          </pattern>
        </defs>
        <rect width="210" height="297" fill="#f5df99" />
        <rect x="8.4" y="8.4" width="193.2" height="280.2" fill="url(#bk-gold)" />
      </svg>
      <p className={`relative ${caps(t("keepsake.bookPage.brand"))}`} style={{ paddingTop: u(18), fontSize: u(4.4), fontWeight: 700 }}>
        {t("keepsake.bookPage.brand")}
      </p>
      <img src={goldTree} alt="" className="absolute" style={{ width: u(172), left: u(19), top: u(47) }} />
      <div className="bk-band" />
      <div className="bk-plate">
        <img src={swash} alt="" />
        <div>
          <h3 style={{ fontSize: u(fit(title, 13, 120, 1.5)) }}>{title}</h3>
          <p style={{ marginTop: u(2), fontSize: u(4.6) }}>{line}</p>
        </div>
        <img src={swash} alt="" />
      </div>
    </>
  );
}

function ColourCover({ title, line, day, slots }: { title: string; line: string; day: string; slots: (PosterPerson | null)[] }) {
  const { t } = useTranslation();
  return (
    <>
      <p className={caps(t("keepsake.bookPage.brand"))} style={{ paddingTop: u(26), fontSize: u(4), color: "var(--bk-gold)", fontWeight: 600 }}>
        {t("keepsake.bookPage.brand")}
      </p>
      <h3 style={{ margin: `${u(9)} ${u(20)} 0`, fontFamily: FAN_FACES.title, fontSize: u(fit(title, 19, 158, 1.5)), lineHeight: 1.2 }}>{title}</h3>
      <div className="absolute" style={{ width: u(156), left: u(27), top: u(101) }}>
        <ColourFan kind="circle" slots={slots} rings={5} bare="emblem" />
      </div>
      <p className="absolute inset-x-0" style={{ top: u(266), fontSize: u(4.6) }}>
        {line} · {day}
      </p>
    </>
  );
}

function BlankColourFan() {
  const { t } = useTranslation();
  return (
    <div className="bk-circle">
      <p>{t("keepsake.bookPage.fanRings")}</p>
      <ColourFan kind="circle" slots={[]} rings={4} bare="blank" />
    </div>
  );
}

function Contents({ pages, day }: { pages: BookPage[]; day: string }) {
  const { t } = useTranslation();
  const rows: { name: string; page: number; kind: string }[] = [];
  pages.forEach((p, i) => {
    const name =
      p.kind === "chart" || p.kind === "circle" ? t("keepsake.bookPage.chartOf", { name: p.name }) : p.kind === "register" ? partName(t, p) : p.kind === "index" || p.kind === "fan" || p.kind === "memory" ? t(`keepsake.bookPage.${p.kind}`) : null;
    const last = rows[rows.length - 1];
    // a chapter over several sheets is listed once; two charts may be of people with the same name
    if (name && (p.kind === "chart" || p.kind === "circle" || last?.kind !== p.kind || last.name !== name)) rows.push({ name, page: i + 1, kind: p.kind });
  });
  return (
    <div className="bk-body">
      <nav aria-label={t("keepsake.bookPage.toContents")} className={`bk-contents ${rows.length > 15 ? "bk-many" : ""}`}>
        {rows.map((r) => (
          <a key={r.page} href={`#${sheetId(r.page)}`}>
            <span>{r.name}</span>
            <span>{r.page}</span>
          </a>
        ))}
      </nav>
      <p className="bk-note">
        {t("keepsake.bookPage.recorded", { date: day })} {t("keepsake.privacy")}
      </p>
    </div>
  );
}

function Chart({ page: { tree, slots } }: { page: Extract<BookPage, { kind: "chart" }> }) {
  const [w, h] = [182, 209];
  const col = w / tree.columns;
  const row = Math.min(h / tree.generations, 48);
  const box = Math.min(row * 0.62, 20);
  const top = (h - row * tree.generations) / 2;
  const y = (g: number) => top + (tree.generations - 1 - g) * row + (row - box) / 2;
  const at = new Map(tree.nodes.map((n) => [n.slot, n]));
  return (
    <>
      <img src={greenTree} alt="" className="bk-behind" style={{ width: u(178), top: u(92) }} />
      <div className="bk-chart">
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" fill="none" stroke="#a67a37" strokeWidth={0.6} aria-hidden>
          {tree.nodes.map((n) => {
            const above = n.parents.map((s) => at.get(s)!);
            if (!above.length) return null;
            const mid = y(n.generation) - (row - box) / 2;
            return <path key={n.slot} d={`${above.map((p) => `M${p.column * col} ${y(p.generation) + box}V${mid}H${n.column * col}`).join("")}V${y(n.generation)}`} />;
          })}
        </svg>
        {tree.nodes.map((n) => {
          const wide = Math.min(tree.room[n.generation]! * col - 3, 66);
          const { name, years } = slots[n.slot]!;
          return (
            <div key={n.slot} className={`bk-box ${n.slot === 0 ? "bk-box-first" : ""}`} style={{ left: u(n.column * col), top: u(y(n.generation)), width: u(wide), height: u(box), fontSize: u(Math.min(4.6, fit(name, 4.6, wide - 4, box > 14 ? 2 : 1.7))) }}>
              <span>{name}</span>
              {years && <span style={{ fontSize: "0.8em" }}>{years}</span>}
            </div>
          );
        })}
      </div>
    </>
  );
}

function BlankFan() {
  const { t } = useTranslation();
  const [cx, cy] = [88, 100];
  const rings = [22, 44, 65, 86];
  const point = (r: number, a: number) => `${cx - Math.cos(a * Math.PI) * r} ${cy - Math.sin(a * Math.PI) * r}`;
  return (
    <>
      <img src={greenTree} alt="" className="bk-behind" style={{ width: u(104), top: u(172) }} />
      <div className="bk-chart" style={{ insetInline: u(17) }}>
        <p className="text-center">{t("keepsake.bookPage.fanRings")}</p>
        <svg viewBox="0 0 176 209" stroke="#a67a37" strokeWidth={0.5} aria-hidden>
          {[...rings].reverse().map((r, i) => (
            <path key={r} d={`M${point(r, 0)}A${r} ${r} 0 0 1 ${point(r, 1)}Z`} fill={["#fdf8ea", "#e6ebdc", "#f9ecd2", "#e8d5ae"][i]} />
          ))}
          {rings.slice(1).map((r, g) => Array.from({ length: 2 ** (g + 1) - 1 }, (_, k) => <path key={`${g}-${k}`} d={`M${point(rings[g]!, (k + 1) / 2 ** (g + 1))}L${point(r, (k + 1) / 2 ** (g + 1))}`} />))}
        </svg>
      </div>
    </>
  );
}

function Entry({ entry: { person: p, parents, partners, children, generation }, tag }: { entry: Listed; tag: boolean }) {
  const { t, i18n } = useTranslation();
  const day = (d: unknown) => formatDate(d as GenealogicalDate, t, i18n.language);
  const dates = p.profile_status === "deceased" ? [p.birth_date && t("keepsake.born", { date: day(p.birth_date) }), p.death_date && t("keepsake.died", { date: day(p.death_date) })].filter(Boolean).join(" · ") : "";
  const facts = [
    ["rowParents", parents],
    ["rowPartners", partners],
    ["rowChildren", children],
  ] as const;
  return (
    <div className="bk-entry">
      <div className="bk-photo">
        <PersonAvatar name={p.display_name} photoId={p.portrait_document_id} size="md" print />
      </div>
      <div className="min-w-0 flex-1">
        <h4 className="bk-name">
          {p.display_name}
          {tag && <span className="bk-label shrink-0">{t("keepsake.generation", { n: generation })}</span>}
        </h4>
        {dates && <p style={{ fontFamily: "var(--font-sans)" }}>{dates}</p>}
        <dl className="bk-facts">
          {facts.map(
            ([label, names]) =>
              names.length > 0 && (
                <div key={label} className="contents">
                  <dt className="bk-label">{t(`keepsake.bookPage.${label}`)}</dt>
                  <dd>{nameList(names, i18n.language)}</dd>
                </div>
              ),
          )}
        </dl>
      </div>
    </div>
  );
}
