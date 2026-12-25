import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Eye, EyeOff, UserRoundPlus } from "lucide-react";
import type { PhotoPersonOut, PhotoPosition } from "../../api/types";
import { useAddDocumentLink, useDocument, useDocumentImage, usePhotoPeople, useRemoveDocumentLink, useSetPhotoPosition } from "../../api/hooks/documents";
import { PersonPicker } from "../pickers";
import { Button } from "../ui/Button";
import { ErrorAlert, LiveRegion, Spinner } from "../ui/feedback";
import { between } from "./crops";
import { BIG, BIG_PICKER } from "./shared";

/** Has this device already seen the first face named in this family's photos? Shown once, then never again. */
function firstFaceNamed(treeId: string): boolean {
  const key = `vsh_first_face:${treeId}`;
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
    return true;
  } catch {
    return false; // storage may be unavailable (private mode): better silent than repeated
  }
}

/** A drag shorter than this is a tap. */
const TAP = 0.02;
const START_SIZE = 0.18;

/**
 * A photo with the names of the people in it, placed by hand (ADR-0045; there is no face
 * recognition). The server sends only people this viewer may see. Marking is offered when the server
 * says the viewer may edit the photo's details; pass `canEdit={false}` for a plain viewer.
 * `imageClass` limits the photo's height where the names must fit below it; `heading` keeps the page's outline in order.
 */
export function TaggedPhoto({ treeId, documentId, alt, canEdit = true, imageClass = "max-h-[70vh]", heading: Heading = "h3" }: { treeId: string; documentId: string; alt: string; canEdit?: boolean; imageClass?: string; heading?: "h2" | "h3" | "h5" }) {
  const { t } = useTranslation();
  const doc = useDocument(treeId, documentId);
  const ready = !!doc.data?.variants?.includes("preview");
  const image = useDocumentImage(treeId, documentId, "preview", ready);
  const people = usePhotoPeople(treeId, documentId);
  const place = useSetPhotoPosition(treeId, documentId);
  const addLink = useAddDocumentLink(treeId, documentId);
  const removeLink = useRemoveDocumentLink(treeId, documentId);
  const [showNames, setShowNames] = useState(true);
  const [marking, setMarking] = useState<PhotoPersonOut | null>(null);
  const [draft, setDraft] = useState<PhotoPosition | null>(null);
  const [adding, setAdding] = useState(false);
  const [moment, setMoment] = useState(""); // the name of the first person ever placed (audit, "Moments")
  const [status, setStatus] = useState("");
  const [ratio, setRatio] = useState(1); // width / height of the photo, to draw square boxes
  const listId = useId();
  const area = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const editable = canEdit && !!doc.data?.can_edit_details;
  const list = people.data ?? [];

  useEffect(() => {
    if (marking) markRef.current?.focus();
  }, [marking]);

  const begin = (p: PhotoPersonOut) => {
    setMarking(p);
    setDraft(p.position ?? around(0.5, 0.4, START_SIZE, ratio));
    setStatus("");
    setMoment("");
  };
  const size = draft?.w ?? 0;
  const at = (e: PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    const f = (v: number) => Math.min(1, Math.max(0, v));
    return { x: f((e.clientX - r.left) / r.width), y: f((e.clientY - r.top) / r.height) };
  };
  const drag = (e: PointerEvent, last: boolean) => {
    if (!from.current) return;
    const p = at(e);
    const b = between(from.current.x, from.current.y, p.x, p.y);
    if (b.w >= TAP && b.h >= TAP) setDraft(b);
    else if (last) setDraft((d) => (d ? moved(d, p.x, p.y) : d));
    if (last) from.current = null;
  };
  const save = () => {
    if (!marking || !draft) return;
    place.mutate(
      { linkId: marking.link_id, position: draft },
      {
        onSuccess: () => {
          const first = !list.some((p) => p.position) && firstFaceNamed(treeId);
          setMoment(first ? marking.display_name : "");
          setStatus(`${t("memories.tags.marked", { name: marking.display_name })}${first ? ` ${t("hm.firstFace", { name: marking.display_name })}` : ""}`);
          setMarking(null);
        },
      },
    );
  };

  if (doc.error || image.error || people.error) return <ErrorAlert error={doc.error || image.error || people.error} />;
  if (doc.data && !ready && doc.data.preview_status !== "pending" && doc.data.preview_status !== "running") return <p className="text-base text-ink-muted">{t("memories.tags.noPreview")}</p>;
  if (!image.data || !people.data) return <Spinner label={t("memories.tags.loading")} />;

  const marked = list.filter((p) => p.position && p.link_id !== marking?.link_id);
  return (
    <div className="space-y-3">
      {marking && (
        <div ref={markRef} tabIndex={-1} className="rounded-lg border border-haldi-300 bg-haldi-100/60 px-3 py-2 text-base outline-none">
          {t("memories.tags.help", { name: marking.display_name })}
        </div>
      )}
      <div className="flex justify-center rounded-xl bg-stone-200 p-2">
        <div
          ref={area}
          data-testid="tagged-photo"
          className={`relative select-none ${marking ? "cursor-crosshair touch-none" : ""}`}
          onPointerDown={(e) => {
            if (!marking || e.button !== 0 || !e.isPrimary) return;
            from.current = at(e);
            area.current?.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => drag(e, false)}
          onPointerUp={(e) => drag(e, true)}
          onPointerCancel={() => (from.current = null)}
        >
          <img src={image.data} alt={alt} draggable={false} className={`block max-w-full ${imageClass}`} onLoad={(e) => setRatio(e.currentTarget.naturalWidth / Math.max(1, e.currentTarget.naturalHeight))} />
          {showNames && marked.map((p) => <Mark key={p.link_id} position={p.position!} name={p.display_name} faded={!!marking} />)}
          {marking && draft && <Mark position={draft} name={marking.display_name} active />}
        </div>
      </div>

      {marking && draft ? (
        <div className="space-y-3">
          <Slider label={t("memories.tags.across")} value={draft.x + (draft.w ?? 0) / 2} onChange={(v) => setDraft(moved(draft, v, draft.y + (draft.h ?? 0) / 2))} />
          <Slider label={t("memories.tags.down")} value={draft.y + (draft.h ?? 0) / 2} onChange={(v) => setDraft(moved(draft, draft.x + (draft.w ?? 0) / 2, v))} />
          <Slider label={t("memories.tags.size")} value={size} max={0.6} onChange={(v) => setDraft(around(draft.x + (draft.w ?? 0) / 2, draft.y + (draft.h ?? 0) / 2, v, ratio))} />
          <ErrorAlert error={place.error} />
          <div className="flex flex-wrap gap-3">
            <Button className={BIG} loading={place.isPending} onClick={save}>
              {t("memories.tags.save", { name: marking.display_name })}
            </Button>
            <Button variant="secondary" className={BIG} onClick={() => setMarking(null)}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {moment && <p className="rounded-lg bg-leaf-50 px-4 py-3 font-display text-lg text-ink">{t("hm.firstFace", { name: moment })}</p>}
          {marked.length > 0 && (
            <Button variant="secondary" className={BIG} aria-pressed={showNames} icon={showNames ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />} onClick={() => setShowNames(!showNames)}>
              {showNames ? t("memories.tags.hideNames") : t("memories.tags.showNames")}
            </Button>
          )}
          <Heading id={listId} className="font-display text-lg font-semibold">
            {t("memories.tags.people")}
          </Heading>
          {list.length > 0 ? (
            <div>
              <ul className="divide-y divide-stone-200" aria-labelledby={listId}>
                {list.map((p) => (
                  <li key={p.link_id} className="flex flex-wrap items-center justify-between gap-x-3 py-1.5 text-base">
                    <span className="py-2 font-medium">{p.display_name}</span>
                    {editable && (
                      <span className="flex flex-wrap gap-1">
                        <Button variant="secondary" className={BIG} aria-label={t(p.position ? "memories.tags.moveFor" : "memories.tags.markFor", { name: p.display_name })} onClick={() => begin(p)}>
                          {p.position ? t("memories.tags.move") : t("memories.tags.mark")}
                        </Button>
                        {p.position ? (
                          <Button
                            variant="ghost"
                            className={BIG}
                            aria-label={t("memories.tags.clearFor", { name: p.display_name })}
                            onClick={() => place.mutate({ linkId: p.link_id, position: null }, { onSuccess: () => setStatus(t("memories.tags.cleared", { name: p.display_name })) })}
                          >
                            {t("memories.tags.clear")}
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            className={BIG}
                            aria-label={t("memories.tags.notInFor", { name: p.display_name })}
                            onClick={() => removeLink.mutate(p.link_id, { onSuccess: () => setStatus(t("memories.tags.takenOut", { name: p.display_name })) })}
                          >
                            {t("memories.tags.notIn")}
                          </Button>
                        )}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-base text-ink-muted">{t("memories.tags.nobody")}</p>
          )}
          <ErrorAlert error={place.error || addLink.error || removeLink.error} />
          {editable &&
            (adding ? (
              <div className={BIG_PICKER}>
                <PersonPicker
                  treeId={treeId}
                  label={t("memories.tags.whoElse")}
                  hint={t("memories.tags.whoElseHint")}
                  value={null}
                  excludeIds={list.map((p) => p.person_id)}
                  onChange={(p) => {
                    if (!p) return;
                    addLink.mutate(
                      { target_type: "person", target_id: p.id },
                      {
                        onSuccess: (l) => {
                          setAdding(false);
                          begin({ link_id: l.id, person_id: p.id, display_name: p.display_name, position: null });
                        },
                      },
                    );
                  }}
                />
              </div>
            ) : (
              <Button variant={list.length ? "ghost" : "primary"} className={BIG} icon={<UserRoundPlus className="size-5" aria-hidden />} onClick={() => setAdding(true)}>
                {t("memories.tags.addPerson")}
              </Button>
            ))}
        </>
      )}
      <LiveRegion message={status} />
    </div>
  );
}

/** A square-looking box of `size` (a fraction of the width) centred on a point and kept inside the
 *  photo; size 0 is a plain dot. */
export function around(cx: number, cy: number, size: number, ratio: number): PhotoPosition {
  if (size < 0.01) return { x: cx, y: cy };
  const w = Math.min(size, 1);
  const h = Math.min(size * ratio, 1);
  return { x: Math.min(Math.max(cx - w / 2, 0), 1 - w), y: Math.min(Math.max(cy - h / 2, 0), 1 - h), w, h };
}

/** The same mark with its middle somewhere else, kept inside the photo. */
export function moved(p: PhotoPosition, cx: number, cy: number): PhotoPosition {
  const [w, h] = [p.w ?? 0, p.h ?? 0];
  return { ...p, x: Math.min(Math.max(cx - w / 2, 0), 1 - w), y: Math.min(Math.max(cy - h / 2, 0), 1 - h) };
}

function Mark({ position: p, name, active, faded }: { position: PhotoPosition; name: string; active?: boolean; faded?: boolean }) {
  const { w, h } = { w: p.w ?? 0, h: p.h ?? 0 };
  const centre = p.x + w / 2;
  const above = p.y + h > 0.85;
  // while one face is being placed the other frames step back; their names stay readable
  // the name leans towards the middle of the photo, so it is never cut off at the edge
  const lean = centre < 0.33 ? "left-0" : centre > 0.67 ? "right-0" : "left-1/2 -translate-x-1/2";
  return (
    <div className="pointer-events-none absolute" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }}>
      {p.w ? (
        <div className={`size-full rounded border-[3px] ${faded ? "opacity-50" : ""} ${active ? "border-dashed border-haldi-300" : "border-white"} shadow-[0_0_0_1px_rgb(0_0_0/0.6)]`} />
      ) : (
        <div className={`absolute size-4 -translate-1/2 rounded-full border-2 border-white shadow ${faded ? "opacity-50" : ""} ${active ? "bg-haldi-500" : "bg-kumkum-700"}`} />
      )}
      <span className={`absolute ${lean} ${above ? "bottom-full mb-2" : "top-full mt-2"} max-w-40 truncate rounded bg-ink px-1.5 py-0.5 text-base font-medium text-white`}>{name}</span>
    </div>
  );
}

function Slider({ label, value, max = 1, onChange }: { label: string; value: number; max?: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:gap-3">
      <label htmlFor={id} className="text-base sm:w-40">
        {label}
      </label>
      <input id={id} type="range" min={0} max={Math.round(max * 100)} value={Math.round(value * 100)} aria-valuetext={`${Math.round(value * 100)}%`} onChange={(e) => onChange(Number(e.target.value) / 100)} className="h-11 w-full accent-kumkum-700 sm:max-w-sm" />
    </div>
  );
}
