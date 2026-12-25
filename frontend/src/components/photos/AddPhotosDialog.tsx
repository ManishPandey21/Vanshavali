import { useEffect, useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ImageIcon, ImagePlus } from "lucide-react";
import type { DocumentOut } from "../../api/types";
import { ApiError } from "../../api/client";
import { useUploadDocument } from "../../api/hooks/documents";
import { useTreeCtx } from "../../lib/tree-context";
import { uploadErrorMessage } from "../documents/DocumentBits";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ErrorAlert, LiveRegion } from "../ui/feedback";
import { Field, TextInput } from "../ui/form";

/** Who sees a new photo. Other choices are on the photo's own page. */
export type PhotoAudience = "TREE_MEMBERS" | "ONLY_ME";

/**
 * Add one or many photos in one go. Everything goes through the vault's checks (type, malware
 * scan). When a relative keeps things more private than "the family", the server refuses, and the
 * dialog says so and offers "Only me" instead of sharing less than was asked without telling.
 */
export function AddPhotosDialog({ person, single = false, title, onClose, onAdded }: { person?: { id: string; name: string }; single?: boolean; title?: string; onClose: () => void; onAdded?: (docs: DocumentOut[]) => void | Promise<unknown> }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const upload = useUploadDocument(treeId);
  const fileId = useId();
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState("");
  const [audience, setAudience] = useState<PhotoAudience>("TREE_MEMBERS");
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState<{ name: string; error: unknown }[]>([]);
  const [busy, setBusy] = useState(false);
  const tooOpen = failed.some((f) => f.error instanceof ApiError && f.error.code === "privacy_too_open");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!files.length || busy) return;
    setBusy(true);
    setFailed([]);
    setDone(0);
    const added: DocumentOut[] = [];
    const errors: { name: string; error: unknown }[] = [];
    for (const file of files) {
      try {
        added.push(
          await upload.mutateAsync({
            file,
            category: "photo",
            title: caption.trim() || file.name,
            privacy_level: audience,
            ...(person ? { link_target_type: "person" as const, link_target_id: person.id } : {}),
          }),
        );
        setDone(added.length);
      } catch (error) {
        errors.push({ name: file.name, error });
      }
    }
    try {
      if (added.length) await onAdded?.(added);
    } catch (error) {
      errors.push({ name: "", error });
    }
    setBusy(false);
    if (!errors.length) onClose();
    else {
      setFailed(errors);
      setFiles(files.filter((f) => errors.some((x) => x.name === f.name)));
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={title ?? (person ? t("photos.addOf", { name: person.name }) : t("photos.addTitle"))}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="add-photos" loading={busy} disabled={!files.length}>
            {files.length > 1 ? t("photos.addCount", { count: files.length }) : t("photos.addOne")}
          </Button>
        </>
      }
    >
      <form id="add-photos" onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <div>
          <label htmlFor={fileId} className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-stone-400 bg-parchment px-4 py-5 text-center focus-within:border-kumkum-700 hover:bg-parchment-deep">
            {files.length ? <Chosen files={files} /> : <ImagePlus className="size-8 text-kumkum-700" aria-hidden />}
            <span className="text-base font-semibold">{files.length ? t("photos.chosen", { count: files.length }) : single ? t("photos.chooseOne") : t("photos.choose")}</span>
            <span className="text-sm text-ink-muted">{files.length ? t("photos.chooseOther") : t("photos.chooseHint")}</span>
            <input
              id={fileId}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              multiple={!single}
              className="sr-only"
              data-autofocus
              onChange={(e) => {
                if (!e.target.files?.length) return; // the chooser was closed again: keep what was picked
                setFiles([...(e.target.files ?? [])]);
                setFailed([]);
              }}
            />
          </label>
        </div>
        {!single && (
          <Field label={t("photos.captionOptional")} hint={t("photos.captionExample")}>
            {(p) => <TextInput {...p} value={caption} maxLength={300} onChange={(e) => setCaption(e.target.value)} />}
          </Field>
        )}
        <fieldset>
          <legend className="label">{t("photos.whoCanSee")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(["TREE_MEMBERS", "ONLY_ME"] as const).map((a) => (
              <label key={a} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-stone-300 bg-white px-3 py-2 text-base has-checked:border-kumkum-700 has-checked:bg-kumkum-50">
                <input type="radio" name="photo-audience" className="size-5 accent-kumkum-700" checked={audience === a} onChange={() => setAudience(a)} />
                {t(`photos.audience.${a}`)}
              </label>
            ))}
          </div>
        </fieldset>
        {busy && files.length > 1 && <p className="text-base">{t("photos.progress", { done, total: files.length })}</p>}
        {tooOpen ? (
          <p role="alert" className="rounded-lg border border-haldi-300 bg-haldi-100 p-3 text-base">
            {t("photos.tooOpen")}
          </p>
        ) : (
          failed.map((f, i) => (
            <div key={i}>
              {f.name && <p className="text-sm font-medium break-all">{f.name}</p>}
              <ErrorAlert error={uploadErrorMessage(f.error, t) ? new Error(uploadErrorMessage(f.error, t)!) : f.error} />
            </div>
          ))
        )}
        <LiveRegion message={busy ? t("photos.progress", { done, total: files.length }) : ""} />
      </form>
    </Dialog>
  );
}

const SHOWN = 6;

/** Small pictures of what was picked, so the reader sees the right photos before adding them. */
function Chosen({ files }: { files: File[] }) {
  const { t } = useTranslation();
  const [urls, setUrls] = useState<string[]>([]);
  const [unreadable, setUnreadable] = useState<string[]>([]); // HEIC, in most browsers
  useEffect(() => {
    const made = files.slice(0, SHOWN).map((f) => URL.createObjectURL(f));
    setUrls(made);
    setUnreadable([]);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  return (
    <span className="mb-1 flex flex-wrap items-center justify-center gap-2" data-testid="chosen-photos">
      {urls.map((u, i) =>
        unreadable.includes(u) ? (
          <span key={u} className="grid size-20 place-items-center rounded-lg bg-parchment-deep text-ink-muted">
            <ImageIcon className="size-7" aria-hidden />
          </span>
        ) : (
          <img key={u} src={u} alt="" title={files[i]?.name} className={`rounded-lg bg-white object-cover ${files.length === 1 ? "h-40 max-w-full object-contain" : "size-20"}`} onError={() => setUnreadable((x) => [...x, u])} />
        ),
      )}
      {files.length > SHOWN && <span className="text-base font-medium">{t("photos.more", { count: files.length - SHOWN })}</span>}
    </span>
  );
}
