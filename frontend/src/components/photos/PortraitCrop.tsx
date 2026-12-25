import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import { fetchDocumentFile, useUploadDocument } from "../../api/hooks/documents";
import type { DocumentOut } from "../../api/types";
import { CENTRED, MAX_ZOOM, cropSquare, dragCrop, isCentred, type Crop } from "../../lib/crop";
import { useTreeCtx } from "../../lib/tree-context";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ErrorAlert, Spinner } from "../ui/feedback";

/** Side of the saved picture. Shown at most 112 px wide, so this stays sharp on dense screens. */
const OUT = 512;
const VIEW = 560;

/**
 * Only the photo's owner may keep a cropped copy, and never of a photo shared with chosen people: the
 * copy has its own "who can see it", and could not follow a list or a later change by someone else.
 */
export const canCrop = (d: DocumentOut) => !!d.is_owner && d.privacy_level !== "SELECTED_MEMBERS" && d.privacy_level !== "CUSTOM";

function draw(canvas: HTMLCanvasElement, img: HTMLImageElement, crop: Crop) {
  const g = canvas.getContext("2d");
  if (!g) return;
  const { sx, sy, size } = cropSquare(img.naturalWidth, img.naturalHeight, crop);
  g.imageSmoothingQuality = "high";
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(img, sx, sy, size, size, 0, 0, canvas.width, canvas.height);
}

/**
 * Move and zoom a photo inside the round frame, then save (audit item 48). The original stays as it
 * is in the vault; a changed frame is stored as a second, small photo with the same privacy and the
 * same people, which becomes the profile photo.
 */
export function PortraitCrop({ doc, name, onChoose, onClose }: { doc: DocumentOut; name: string; onChoose: (documentId: string) => Promise<unknown>; onClose: () => void }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const upload = useUploadDocument(treeId);
  const [crop, setCrop] = useState<Crop>(CENTRED);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const id = useId();
  // a photo just added gets its viewing copy a moment later
  const file = useQuery({
    queryKey: ["tree", treeId, "document", doc.id, "crop-source"],
    queryFn: async () => (await fetchDocumentFile(treeId, doc.id, "preview")).blob,
    retry: 6,
    retryDelay: 1200,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!file.data) return;
    const url = URL.createObjectURL(file.data);
    const image = new Image();
    image.onload = () => setImg(image);
    image.onerror = () => setError(new Error(t("ppl.crop.unreadable")));
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file.data, t]);

  useEffect(() => {
    if (img && canvas.current) draw(canvas.current, img, crop);
  }, [img, crop]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      let chosen = doc.id;
      if (img && !isCentred(crop)) {
        const out = document.createElement("canvas");
        out.width = out.height = OUT;
        draw(out, img, crop);
        const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/jpeg", 0.9));
        if (!blob) throw new Error(t("ppl.crop.unreadable"));
        try {
          const copy = await upload.mutateAsync({
            file: new File([blob], "profile-photo.jpg", { type: "image/jpeg" }),
            category: "photo",
            title: t("ppl.crop.fileTitle", { name }),
            privacy_level: doc.privacy_level,
            audience_branch_id: doc.audience_branch_id ?? undefined,
            allow_download: doc.allow_download,
            // everyone in the original, so the copy is kept as private as each of them asks
            person_ids: [...new Set((doc.links ?? []).filter((l) => l.target_type === "person").map((l) => l.target_id))],
          });
          chosen = copy.id;
        } catch (e) {
          // the very same frame was saved before: use that copy
          const same = e instanceof ApiError && e.code === "duplicate_document" ? (e.details as { existing_document_id?: string } | undefined)?.existing_document_id : undefined;
          if (!same) throw e;
          chosen = same;
        }
      }
      await onChoose(chosen);
      onClose();
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  };

  const slider = (key: keyof Crop, label: string, min: number, max: number, step: number) => (
    <label className="grid grid-cols-[6.5rem_1fr] items-center gap-3 text-base" htmlFor={`${id}-${key}`}>
      {label}
      <input
        id={`${id}-${key}`}
        type="range"
        min={min}
        max={max}
        step={step}
        value={crop[key]}
        disabled={!img}
        data-autofocus={key === "zoom" || undefined}
        className="h-11 w-full accent-kumkum-700"
        onChange={(e) => setCrop({ ...crop, [key]: Number(e.target.value) })}
      />
    </label>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      title={t("ppl.crop.title")}
      description={t("ppl.crop.hint")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button loading={saving} disabled={!img} onClick={() => void save()}>
            {t("ppl.crop.save")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!img && !file.isError && !error && <Spinner />}
        <canvas
          ref={canvas}
          width={VIEW}
          height={VIEW}
          role="img"
          aria-label={t("ppl.crop.preview", { name })}
          className={`mx-auto size-64 cursor-grab touch-none rounded-full border-4 border-white bg-parchment-deep shadow-md ring-1 ring-stone-300 active:cursor-grabbing sm:size-72 ${img ? "" : "hidden"}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            from.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            if (!from.current || !img) return;
            const dx = e.clientX - from.current.x;
            const dy = e.clientY - from.current.y;
            from.current = { x: e.clientX, y: e.clientY };
            const frame = e.currentTarget.clientWidth;
            setCrop((c) => dragCrop(img.naturalWidth, img.naturalHeight, c, dx, dy, frame));
          }}
          onPointerUp={() => (from.current = null)}
          onPointerCancel={() => (from.current = null)}
        />
        <div className="space-y-1">
          {slider("zoom", t("ppl.crop.zoom"), 1, MAX_ZOOM, 0.05)}
          {slider("x", t("ppl.crop.x"), -1, 1, 0.05)}
          {slider("y", t("ppl.crop.y"), -1, 1, 0.05)}
        </div>
        <p className="hint">{t("ppl.crop.original")}</p>
        <ErrorAlert error={error ?? file.error} />
      </div>
    </Dialog>
  );
}
