import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Camera, Check, Crop, ImagePlus, Maximize, RotateCw, Save, Trash2, X } from "lucide-react";
import type { DocumentOut, PersonOut } from "../../api/types";
import { api } from "../../api/client";
import { uploadFormData } from "../../api/hooks/documents";
import { peopleKeys } from "../../api/hooks/people";
import { TreeContext, makeTreeCtx } from "../../lib/tree-context";
import { useTree } from "../../api/hooks/trees";
import { PersonPicker } from "../pickers";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/Dialog";
import { ErrorAlert, LiveRegion, Spinner } from "../ui/feedback";
import { Field, Fieldset, TextInput } from "../ui/form";
import { TaggedPhoto } from "./TaggedPhoto";
import { type Box, type Corner, type Turn, between, dragCorner, drawPrint, fit, isPrint, printFile, turned } from "./crops";
import { AudienceChoice, BIG, BIG_PICKER, FIELD, Problem, useAudience, useLeaveWarning, useObjectUrl, useUploadMessage } from "./shared";

interface Named {
  id: string;
  display_name: string;
}
interface Print {
  id: number;
  box: Box;
  turn: Turn;
  caption: string;
  year: string;
  people: Named[];
  error: string | null;
}
const CORNERS: Corner[] = ["nw", "ne", "sw", "se"];
const MAX_PEOPLE = 50;

function yearOf(p: Print): number | null | "bad" {
  if (!p.year.trim()) return null;
  const n = Number(p.year);
  return Number.isInteger(n) && n >= 1000 && n <= new Date().getFullYear() ? n : "bad";
}

export interface AlbumScannerProps {
  treeId: string;
  /** People every print starts with (for example the person whose profile this is opened from). */
  defaultPersonIds?: string[];
  /** Called with the saved photos when the person presses Finish. */
  onDone?: (saved: DocumentOut[]) => void;
}

/**
 * Photograph an album page, cut out the prints, say who is in them, and save each print as its own
 * photo in the vault (ADR-0045). The cutting happens in the browser; the whole page is not uploaded.
 * Works inside or outside a tree route.
 */
export function AlbumScanner(props: AlbumScannerProps) {
  const tree = useTree(props.treeId);
  if (!tree.data) return tree.error ? <ErrorAlert error={tree.error} /> : <Spinner />;
  return (
    <TreeContext.Provider value={makeTreeCtx(tree.data)}>
      <Scanner {...props} />
    </TreeContext.Provider>
  );
}

function Scanner({ treeId, defaultPersonIds = [], onDone }: AlbumScannerProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const message = useUploadMessage();
  const headingId = useId();
  const [pageFile, setPageFile] = useState<File | null>(null);
  const pageUrl = useObjectUrl(pageFile);
  const [page, setPage] = useState<HTMLImageElement | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  const [prints, setPrints] = useState<Print[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState<{ at: number; of: number } | null>(null);
  const [saved, setSaved] = useState<DocumentOut[]>([]);
  const [notShared, setNotShared] = useState(false);
  const [startingAgain, setStartingAgain] = useState(false);
  const [status, setStatus] = useState("");
  const nextId = useRef(1);
  const cameraRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLInputElement>(null);
  const savedRef = useRef<HTMLHeadingElement>(null);
  const defaults = useQueries({
    queries: defaultPersonIds.map((id) => ({ queryKey: peopleKeys.person(treeId, id), queryFn: () => api.get<PersonOut>(`/trees/${treeId}/people/${id}`) })),
    combine: (r) => r.flatMap((q) => (q.data ? [{ id: q.data.id, display_name: q.data.display_name }] : [])),
  });
  const audience = useAudience(defaultPersonIds.length > 0 || prints.some((p) => p.people.length > 0));
  useLeaveWarning(prints.length > 0);
  const done = saved.length > 0 && prints.length === 0;
  useEffect(() => {
    if (done) savedRef.current?.focus();
  }, [done]);

  const patch = (id: number, over: Partial<Print>) => setPrints((ps) => ps.map((p) => (p.id === id ? { ...p, error: null, ...over } : p)));
  const add = (box: Box) => {
    const id = nextId.current++;
    setPrints((ps) => [...ps, { id, box: fit(box), turn: 0, caption: "", year: "", people: defaults, error: null }]);
    setSelected(id);
    setStatus(t("memories.album.added", { n: prints.length + 1 }));
  };
  const remove = (id: number) => {
    setPrints((ps) => ps.filter((p) => p.id !== id));
    setSelected(null);
    setStatus(t("memories.album.removed"));
  };
  const take = (f: File | undefined) => {
    if (!f) return;
    setPage(null);
    setUnreadable(false);
    setPrints([]);
    setSelected(null);
    setSubmitted(false);
    setPageFile(f);
  };
  const startAgain = () => {
    setStartingAgain(false);
    setPageFile(null);
    setPage(null);
    setPrints([]);
    setSubmitted(false);
    for (const r of [cameraRef, chooseRef]) if (r.current) r.current.value = "";
  };

  const save = async () => {
    setSubmitted(true);
    if (!page || audience.problem || prints.some((p) => yearOf(p) === "bad")) return;
    const waiting = prints;
    const kept: DocumentOut[] = [];
    let failures = 0;
    for (const [i, p] of waiting.entries()) {
      setSaving({ at: i + 1, of: waiting.length });
      const year = yearOf(p);
      const caption = p.caption.trim();
      try {
        const doc = await api.upload<DocumentOut>(
          `/trees/${treeId}/documents`,
          uploadFormData({
            file: await printFile(page, p.box, p.turn, `album-print-${p.id}.jpg`),
            category: "photo",
            title: caption || t("memories.album.defaultTitle"),
            document_date: typeof year === "number" ? { precision: "circa", year } : undefined,
            person_ids: p.people.map((x) => x.id),
            ...audience.fields,
          }),
        );
        await audience.share(doc).catch(() => setNotShared(true));
        kept.push(doc);
        setPrints((ps) => ps.filter((x) => x.id !== p.id)); // saved ones are not sent twice on a retry
      } catch (e) {
        failures += 1;
        patch(p.id, { error: message(e) });
      }
    }
    setSaving(null);
    setSaved((s) => [...s, ...kept]);
    setStatus(failures ? t("memories.album.someFailed", { saved: kept.length, count: failures }) : t("memories.album.savedCount", { count: kept.length }));
    void qc.invalidateQueries({ queryKey: ["tree", treeId] });
  };

  return (
    <section aria-labelledby={headingId} className="space-y-5">
      <div>
        <h2 id={headingId} className="font-display text-xl font-semibold">
          {t("memories.album.title")}
        </h2>
        {!done && <p className="mt-1 text-base text-ink-muted">{t("memories.album.intro")}</p>}
      </div>
      <LiveRegion message={status} />

      {!pageFile && (
        <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:p-5">
          {/* a computer has no album camera to open: there both buttons would do the same */}
          <Button className={`${BIG} [@media(pointer:fine)]:hidden`} icon={<Camera className="size-5" aria-hidden />} onClick={() => cameraRef.current?.click()}>
            {t("memories.album.takePhoto")}
          </Button>
          <Button variant="secondary" className={BIG} icon={<ImagePlus className="size-5" aria-hidden />} onClick={() => chooseRef.current?.click()}>
            {t("memories.album.choosePhoto")}
          </Button>
        </div>
      )}
      <input ref={cameraRef} hidden type="file" accept="image/*" capture="environment" aria-label={t("memories.album.takePhoto")} onChange={(e) => take(e.target.files?.[0])} />
      <input ref={chooseRef} hidden type="file" accept="image/*" aria-label={t("memories.album.choosePhoto")} onChange={(e) => take(e.target.files?.[0])} />

      {unreadable && (
        <>
          <Problem>{t("memories.album.unreadable")}</Problem>
          <Button variant="secondary" className={BIG} onClick={() => chooseRef.current?.click()}>
            {t("memories.album.chooseAnother")}
          </Button>
        </>
      )}

      {pageUrl && !unreadable && !done && (
        <>
          <PageEditor
            url={pageUrl}
            prints={prints}
            selected={selected}
            onSelect={setSelected}
            onLoad={setPage}
            onError={() => setUnreadable(true)}
            onAdd={add}
            onChange={(id, box) => patch(id, { box })}
          />
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" className={BIG} disabled={!page || !!saving} icon={<Crop className="size-5" aria-hidden />} onClick={() => add({ x: 0.25, y: 0.25, w: 0.5, h: 0.3 })}>
              {t("memories.album.addPrint")}
            </Button>
            <Button variant="secondary" className={BIG} disabled={!page || !!saving} icon={<Maximize className="size-5" aria-hidden />} onClick={() => add({ x: 0, y: 0, w: 1, h: 1 })}>
              {t("memories.album.wholePhoto")}
            </Button>
            <Button variant="ghost" className={BIG} disabled={!!saving} onClick={() => (prints.length ? setStartingAgain(true) : startAgain())}>
              {t("memories.album.startAgain")}
            </Button>
          </div>

          {page && prints.length > 0 && (
            <>
              <ol className="grid gap-4 lg:grid-cols-2" aria-label={t("memories.album.printsLabel")}>
                {prints.map((p, i) => (
                  <PrintCard
                    key={p.id}
                    treeId={treeId}
                    n={i + 1}
                    page={page}
                    print={p}
                    active={p.id === selected}
                    disabled={!!saving}
                    showErrors={submitted}
                    onFocus={() => setSelected(p.id)}
                    onChange={(over) => patch(p.id, over)}
                    onRemove={() => remove(p.id)}
                  />
                ))}
              </ol>
              <Fieldset legend={t("memories.album.whoSees")} description={t("memories.album.whoSeesHint")}>
                <AudienceChoice audience={audience} showProblems={submitted} />
              </Fieldset>
              {submitted && prints.some((p) => yearOf(p) === "bad") && <Problem>{t("memories.album.checkYears")}</Problem>}
              {!saving && prints.some((p) => p.error) && <Problem>{t("memories.album.someFailed", { saved: saved.length, count: prints.filter((p) => p.error).length })}</Problem>}
              <Button className={`${BIG} w-full sm:w-auto`} loading={!!saving} icon={<Save className="size-5" aria-hidden />} onClick={() => void save()}>
                {saving ? t("memories.album.saving", saving) : t("memories.album.save", { count: prints.length })}
              </Button>
            </>
          )}
        </>
      )}

      {done && (
        <div className="space-y-5">
          <h3 ref={savedRef} tabIndex={-1} className="flex items-center gap-2 text-lg font-semibold text-leaf-700 outline-none">
            <Check className="size-6" aria-hidden />
            {t("memories.album.savedCount", { count: saved.length })}
          </h3>
          {notShared && <Problem>{t("memories.savedNotShared")}</Problem>}
          <p className="text-base">{t("memories.album.markNext")}</p>
          <ul className="space-y-6">
            {saved.map((d) => (
              <li key={d.id} className="card p-4">
                <h4 className="mb-2 text-lg font-semibold break-words">{d.title}</h4>
                <TaggedPhoto treeId={treeId} documentId={d.id} alt={d.title} heading="h5" />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            {onDone && (
              <Button className={BIG} onClick={() => onDone(saved)}>
                {t("memories.album.finish")}
              </Button>
            )}
            <Button
              variant="secondary"
              className={BIG}
              onClick={() => {
                startAgain();
                setSaved([]);
                setNotShared(false);
              }}
            >
              {t("memories.album.anotherPage")}
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={startingAgain}
        danger
        title={t("memories.album.startAgainTitle")}
        body={t("memories.album.startAgainBody")}
        confirmLabel={t("memories.album.startAgain")}
        onClose={() => setStartingAgain(false)}
        onConfirm={startAgain}
      />
    </section>
  );
}

// ---------------------------------------------------------------- the page with its boxes
type Drag = { kind: "draw"; ax: number; ay: number } | { kind: "move"; id: number; from: Box; ax: number; ay: number } | { kind: "corner"; id: number; from: Box; corner: Corner; ax: number; ay: number };

function PageEditor({
  url,
  prints,
  selected,
  onSelect,
  onLoad,
  onError,
  onAdd,
  onChange,
}: {
  url: string;
  prints: Print[];
  selected: number | null;
  onSelect: (id: number) => void;
  onLoad: (img: HTMLImageElement) => void;
  onError: () => void;
  onAdd: (b: Box) => void;
  onChange: (id: number, b: Box) => void;
}) {
  const { t } = useTranslation();
  const helpId = useId();
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [drawing, setDrawing] = useState<Box | null>(null);

  const at = (e: PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const { x, y } = at(e);
    const el = e.target as HTMLElement;
    const holder = el.closest<HTMLElement>("[data-print]");
    const print = holder && prints.find((p) => p.id === Number(holder.dataset.print));
    const corner = el.closest<HTMLElement>("[data-corner]")?.dataset.corner as Corner | undefined;
    if (print) {
      onSelect(print.id);
      drag.current = corner ? { kind: "corner", id: print.id, from: print.box, corner, ax: x, ay: y } : { kind: "move", id: print.id, from: print.box, ax: x, ay: y };
    } else drag.current = { kind: "draw", ax: x, ay: y };
    area.current?.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const { x, y } = at(e);
    if (d.kind === "draw") setDrawing(between(d.ax, d.ay, x, y));
    else if (d.kind === "move") onChange(d.id, fit({ ...d.from, x: d.from.x + x - d.ax, y: d.from.y + y - d.ay }));
    else onChange(d.id, dragCorner(d.from, d.corner, x - d.ax, y - d.ay));
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    setDrawing(null);
    if (d?.kind !== "draw" || e.type === "pointercancel") return;
    const { x, y } = at(e);
    const b = between(d.ax, d.ay, x, y);
    if (isPrint(b)) onAdd(b);
  };
  const key = (e: KeyboardEvent, p: Print) => {
    const step = e.shiftKey ? 0.02 : 0.01;
    const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] ?? [0, 0];
    if (!dx && !dy) return;
    e.preventDefault();
    onChange(p.id, e.shiftKey ? dragCorner(p.box, "se", dx, dy) : fit({ ...p.box, x: p.box.x + dx, y: p.box.y + dy }));
  };

  return (
    <div className="space-y-2">
      <p id={helpId} className="text-base">
        {t("memories.album.drawHelp")}
      </p>
      <div className="flex justify-center rounded-xl bg-stone-200 p-2">
        <div ref={area} data-testid="album-page" className="relative touch-none select-none" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <img src={url} alt={t("memories.album.pageAlt")} draggable={false} className="block max-h-[65vh] max-w-full" onLoad={(e) => onLoad(e.currentTarget)} onError={onError} />
          {prints.map((p, i) => (
            <button
              key={p.id}
              type="button"
              data-print={p.id}
              aria-label={t("memories.album.boxLabel", { n: i + 1 })}
              aria-describedby={helpId}
              onFocus={() => onSelect(p.id)}
              onKeyDown={(e) => key(e, p)}
              className={`absolute cursor-move border-4 ${p.id === selected ? "z-10 border-kumkum-700 bg-kumkum-700/10" : "border-white bg-black/10 outline outline-ink"}`}
              style={{ left: `${p.box.x * 100}%`, top: `${p.box.y * 100}%`, width: `${p.box.w * 100}%`, height: `${p.box.h * 100}%` }}
            >
              <span className="absolute top-1 left-1/2 flex size-7 -translate-x-1/2 items-center justify-center rounded-full bg-kumkum-700 text-base font-bold text-white" aria-hidden>
                {i + 1}
              </span>
              {p.id === selected &&
                CORNERS.map((c) => (
                  <span
                    key={c}
                    data-corner={c}
                    aria-hidden
                    className={`absolute flex size-11 items-center justify-center ${c[0] === "n" ? "-top-6" : "-bottom-6"} ${c[1] === "w" ? "-left-6" : "-right-6"} ${c === "nw" || c === "se" ? "cursor-nwse-resize" : "cursor-nesw-resize"}`}
                  >
                    <span className="size-5 rounded-full border-2 border-white bg-kumkum-700 shadow" />
                  </span>
                ))}
            </button>
          ))}
          {drawing && (
            <div
              aria-hidden
              className="pointer-events-none absolute border-4 border-dashed border-kumkum-700 bg-white/20"
              style={{ left: `${drawing.x * 100}%`, top: `${drawing.y * 100}%`, width: `${drawing.w * 100}%`, height: `${drawing.h * 100}%` }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- one print
function PrintCard({
  treeId,
  n,
  page,
  print,
  active,
  disabled,
  showErrors,
  onFocus,
  onChange,
  onRemove,
}: {
  treeId: string;
  n: number;
  page: HTMLImageElement;
  print: Print;
  active: boolean;
  disabled: boolean;
  showErrors: boolean;
  onFocus: () => void;
  onChange: (over: Partial<Print>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const titleId = useId();
  const { box, turn } = print;
  useEffect(() => {
    if (canvas.current) drawPrint(canvas.current, page, box, turn, 480);
  }, [page, box, turn]);
  const right = box.x + box.w;
  const bottom = box.y + box.h;
  const edges: [string, number, (v: number) => Box][] = [
    ["left", box.x, (v) => dragCorner(box, "nw", v - box.x, 0)],
    ["right", right, (v) => dragCorner(box, "se", v - right, 0)],
    ["top", box.y, (v) => dragCorner(box, "nw", 0, v - box.y)],
    ["bottom", bottom, (v) => dragCorner(box, "se", 0, v - bottom)],
  ];
  return (
    <li className={`card p-4 ${active ? "ring-2 ring-kumkum-700" : ""}`} onFocusCapture={onFocus}>
      <fieldset disabled={disabled} aria-labelledby={titleId} className="space-y-4">
        <h3 id={titleId} className="text-lg font-semibold">
          {t("memories.album.print", { n })}
        </h3>
        <div className="flex justify-center rounded-lg bg-parchment-deep p-2">
          <canvas ref={canvas} role="img" aria-label={t("memories.album.previewAlt", { n })} className="max-h-56 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" className={BIG} icon={<RotateCw className="size-5" aria-hidden />} onClick={() => onChange({ turn: turned(turn) })} aria-label={t("memories.album.turnPrint", { n })}>
            {t("memories.album.turn")}
          </Button>
          <Button variant="ghost" className={BIG} icon={<Trash2 className="size-5" aria-hidden />} onClick={onRemove} aria-label={t("memories.album.removePrint", { n })}>
            {t("memories.album.remove")}
          </Button>
        </div>
        <Field label={<span className="text-base">{t("memories.album.caption")}</span>} hint={<span className="text-base">{t("memories.album.captionHint")}</span>}>
          {(p) => <TextInput {...p} className={FIELD} maxLength={400} value={print.caption} onChange={(e) => onChange({ caption: e.target.value })} />}
        </Field>
        <Field label={<span className="text-base">{t("memories.album.year")}</span>} error={showErrors && yearOf(print) === "bad" ? t("memories.album.yearError") : null}>
          {(p) => <TextInput {...p} className={`${FIELD} max-w-40`} inputMode="numeric" maxLength={4} value={print.year} onChange={(e) => onChange({ year: e.target.value })} />}
        </Field>
        <div className={`space-y-2 ${BIG_PICKER}`}>
          {print.people.length < MAX_PEOPLE && (
            <PersonPicker
              treeId={treeId}
              label={t("memories.album.who")}
              value={null}
              excludeIds={print.people.map((x) => x.id)}
              onChange={(p) => p && onChange({ people: [...print.people, { id: p.id, display_name: p.display_name }] })}
            />
          )}
          {print.people.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={t("memories.album.inPrint", { n })}>
              {print.people.map((x) => (
                <li key={x.id} className="inline-flex items-center rounded-full bg-parchment-deep pl-4 text-base">
                  {x.display_name}
                  <button
                    type="button"
                    className="inline-flex items-center justify-center rounded-full hover:bg-haldi-100"
                    onClick={() => onChange({ people: print.people.filter((y) => y.id !== x.id) })}
                    aria-label={t("memories.album.takeOut", { name: x.display_name })}
                  >
                    <X className="size-5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <details className="rounded-lg border border-stone-200 px-3">
          <summary className="min-h-12 cursor-pointer py-3 text-base font-medium">{t("memories.album.edges")}</summary>
          <p className="text-base text-ink-muted">{t("memories.album.edgesHint")}</p>
          <div className="grid grid-cols-2 gap-3 py-3">
            {edges.map(([edge, value, to]) => (
              <EdgeField key={edge} label={t(`memories.album.edge.${edge}`)} value={value} onCommit={(v) => onChange({ box: to(v) })} />
            ))}
          </div>
        </details>
        {print.error && <Problem>{print.error}</Problem>}
      </fieldset>
    </li>
  );
}

/** A percentage that is applied when the person leaves the field or presses Enter, so typing "85"
 *  does not first move the edge to 8. The arrows of the number field apply at once. */
function EdgeField({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const shown = String(Math.round(value * 100));
  const [text, setText] = useState<string | null>(null);
  const commit = (raw: string) => {
    setText(null);
    const v = Number(raw);
    if (raw.trim() !== "" && Number.isFinite(v) && raw !== shown) onCommit(Math.min(100, Math.max(0, v)) / 100);
  };
  return (
    <Field label={<span className="text-base">{label}</span>}>
      {(p) => (
        <TextInput
          {...p}
          type="number"
          min={0}
          max={100}
          className={FIELD}
          value={text ?? shown}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(e.currentTarget.value);
            }
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              commit(String(Number(text ?? shown) + (e.key === "ArrowUp" ? 1 : -1)));
            }
          }}
        />
      )}
    </Field>
  );
}
