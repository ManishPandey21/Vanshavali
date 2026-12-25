import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Mic, PencilLine, Play, Save, Square, Trash2, Upload } from "lucide-react";
import type { DocumentOut } from "../../api/types";
import { fetchDocumentFile, useDocuments, useUpdateDocument, useUploadDocument } from "../../api/hooks/documents";
import { useMembers } from "../../api/hooks/trees";
import { useTreeCtx } from "../../lib/tree-context";
import { RecordPrivacyBadge } from "../person/badges";
import { Button, buttonClass } from "../ui/Button";
import { ConfirmDialog } from "../ui/Dialog";
import { ErrorAlert, LiveRegion, Spinner } from "../ui/feedback";
import { Field, TextArea, TextInput } from "../ui/form";
import { AudienceChoice, BIG, FIELD, Problem, useAudience, useLeaveWarning, useObjectUrl, useUploadMessage } from "./shared";
import { MAX_SECONDS, canRecord, clock, extensionFor, useRecorder } from "./useRecorder";

const AUDIO_TYPES = "audio/*,.m4a,.mp3,.ogg,.opus,.wav,.webm,.mp4";

/**
 * Voice memories on a person's profile (ADR-0045): record a story here or bring in a recording,
 * listen to it, and write down what is said. Each one is an ordinary vault document (category audio)
 * linked to the person. Must be rendered inside a tree route (uses the tree context).
 */
export function VoiceMemories({ personId, canAdd }: { personId: string; canAdd: boolean }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const headingId = useId();
  const [status, setStatus] = useState("");
  const list = useDocuments(treeId, { category: "audio", target_type: "person", target_id: personId });
  const recordings = list.data?.items ?? [];
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div>
        <h2 id={headingId} className="font-display text-xl font-semibold">
          {t("memories.voice.title")}
        </h2>
        <p className="mt-1 text-base text-ink-muted">{canAdd ? t("memories.voice.intro") : t("memories.voice.introViewer")}</p>
      </div>
      {canAdd && <NewVoiceMemory key={personId} personId={personId} onSaved={(title) => setStatus(t("memories.voice.saved", { title }))} />}
      {status && <p className="rounded-lg border border-leaf-700/30 bg-leaf-50 px-3 py-2 text-base text-leaf-700">{status}</p>}
      <LiveRegion message={status} />
      {list.isLoading && <Spinner />}
      <ErrorAlert error={list.error} />
      {list.data && recordings.length === 0 && <p className="rounded-xl border border-dashed border-stone-300 bg-white/60 px-4 py-6 text-center text-base text-ink-muted">{t("memories.voice.none")}</p>}
      {recordings.length > 0 && (
        <ul className="space-y-3" aria-label={t("memories.voice.list")}>
          {recordings.map((d) => (
            <Recording key={d.id} doc={d} />
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- record or bring in
function NewVoiceMemory({ personId, onSaved }: { personId: string; onSaved: (title: string) => void }) {
  const { t, i18n } = useTranslation();
  const rec = useRecorder();
  const [file, setFile] = useState<File | null>(null);
  const [wrongType, setWrongType] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stopRef = useRef<HTMLButtonElement>(null);
  const supported = canRecord();
  const sound: Blob | null = file ?? rec.recording;
  useLeaveWarning(rec.state === "recording" || !!sound);
  useEffect(() => {
    if (rec.state === "recording") stopRef.current?.focus();
  }, [rec.state]);

  const today = new Date().toLocaleDateString(i18n.language, { day: "numeric", month: "long", year: "numeric" });
  const clear = () => {
    setFile(null);
    rec.reset();
    if (fileRef.current) fileRef.current.value = "";
  };

  if (sound) {
    const upload = file ?? new File([sound], `voice-memory-${new Date().toISOString().slice(0, 10)}.${extensionFor(sound.type)}`, { type: sound.type });
    return (
      <SaveVoiceMemory
        personId={personId}
        file={upload}
        sound={sound}
        initialTitle={file ? file.name.replace(/\.[^.]+$/, "") : t("memories.voice.defaultTitle", { date: today })}
        reachedLimit={!file && rec.seconds >= MAX_SECONDS}
        onDiscard={clear}
        onSaved={(title) => {
          clear();
          onSaved(title);
        }}
      />
    );
  }

  return (
    <div className="card space-y-4 p-4 sm:p-5">
      {rec.state === "recording" ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="flex items-center gap-2 text-lg font-semibold text-red-800">
            <span className="size-3 rounded-full bg-red-700 motion-safe:animate-pulse" aria-hidden />
            {t("memories.voice.recording")}
          </p>
          <p className="font-mono text-4xl tabular-nums" role="timer" aria-label={t("memories.voice.time", { time: clock(rec.seconds) })}>
            {clock(rec.seconds)}
          </p>
          <Button ref={stopRef} variant="danger" className={`${BIG} min-h-16 w-full max-w-xs !text-lg`} icon={<Square className="size-6 fill-current" aria-hidden />} onClick={rec.stop}>
            {t("memories.voice.stop")}
          </Button>
          <p className="text-base text-ink-muted">{t("memories.voice.keepOpen")}</p>
        </div>
      ) : (
        <>
          <p className="rounded-lg border border-haldi-300 bg-haldi-100/60 px-3 py-2 text-base">{t("memories.voice.askFirst")}</p>
          {supported ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <Button
                className={`${BIG} min-h-16 w-full max-w-xs !text-lg`}
                icon={<Mic className="size-6" aria-hidden />}
                loading={rec.state === "asking"}
                onClick={() => {
                  setWrongType(false);
                  void rec.start();
                }}
              >
                {t("memories.voice.record")}
              </Button>
              <p className="max-w-prose text-base text-ink-muted" aria-live="polite">
                {rec.state === "asking" ? t("memories.voice.asking") : t("memories.voice.permission")}
              </p>
            </div>
          ) : (
            <p className="text-base">{t("memories.voice.unsupported")}</p>
          )}
          {rec.problem && <Problem>{t(`memories.voice.problem.${rec.problem}`)}</Problem>}
          <div className="flex flex-col items-center gap-2 border-t border-stone-200 pt-4 text-center">
            <p className="text-base">{t("memories.voice.uploadHint")}</p>
            <Button variant="secondary" className={BIG} icon={<Upload className="size-5" aria-hidden />} onClick={() => fileRef.current?.click()}>
              {t("memories.voice.upload")}
            </Button>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept={AUDIO_TYPES}
              aria-label={t("memories.voice.upload")}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                // phones label some sound files as video, or not at all; the server checks what they hold
                const ok = !f.type || /^(audio|video)\//.test(f.type) || f.type === "application/ogg";
                setWrongType(!ok);
                if (ok) setFile(f);
                else e.target.value = "";
              }}
            />
          </div>
          {wrongType && <Problem>{t("memories.voice.wrongType")}</Problem>}
        </>
      )}
      <LiveRegion message={rec.state === "recording" ? t("memories.voice.recording") : ""} />
    </div>
  );
}

function SaveVoiceMemory({
  personId,
  file,
  sound,
  initialTitle,
  reachedLimit,
  onDiscard,
  onSaved,
}: {
  personId: string;
  file: File;
  sound: Blob;
  initialTitle: string;
  reachedLimit: boolean;
  onDiscard: () => void;
  onSaved: (title: string) => void;
}) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const upload = useUploadDocument(treeId);
  const audience = useAudience(true);
  const message = useUploadMessage();
  const url = useObjectUrl(sound);
  const [title, setTitle] = useState(initialTitle);
  const [submitted, setSubmitted] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [shareError, setShareError] = useState<unknown>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!title.trim() || audience.problem) return;
    upload.mutate(
      { file, category: "audio", title: title.trim(), link_target_type: "person", link_target_id: personId, ...audience.fields },
      {
        onSuccess: async (d) => {
          try {
            await audience.share(d);
          } catch (err) {
            setShareError(err);
            return;
          }
          onSaved(d.title);
        },
      },
    );
  };

  if (shareError)
    return (
      <div className="card space-y-3 p-4 sm:p-5">
        <Problem>{t("memories.savedNotShared")}</Problem>
        <Button className={BIG} onClick={() => onSaved(title.trim())}>
          {t("common.close")}
        </Button>
      </div>
    );
  return (
    <form onSubmit={submit} className="card space-y-5 p-4 sm:p-5" noValidate>
      <div className="space-y-2">
        <h3 ref={headingRef} tabIndex={-1} className="text-lg font-semibold outline-none">
          {t("memories.voice.listenBack")}
        </h3>
        {reachedLimit && <p className="text-base">{t("memories.voice.limit")}</p>}
        {url && <SoundPlayer src={url} label={t("memories.voice.listenBack")} />}
        <p className="text-base text-ink-muted">{t("memories.voice.notSavedYet")}</p>
      </div>
      <Field label={<span className="text-base">{t("memories.voice.name")}</span>} required error={submitted && !title.trim() ? t("common.required") : null}>
        {(p) => <TextInput {...p} className={FIELD} value={title} maxLength={400} onChange={(e) => setTitle(e.target.value)} />}
      </Field>
      <AudienceChoice audience={audience} showProblems={submitted} />
      {upload.error && <Problem>{message(upload.error)}</Problem>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" className={BIG} loading={upload.isPending} icon={<Save className="size-5" aria-hidden />}>
          {t("memories.voice.save")}
        </Button>
        <Button variant="secondary" className={BIG} disabled={upload.isPending} icon={<Trash2 className="size-5" aria-hidden />} onClick={() => setDiscarding(true)}>
          {t("memories.voice.discard")}
        </Button>
      </div>
      <ConfirmDialog
        open={discarding}
        danger
        title={t("memories.voice.discardTitle")}
        body={t("memories.voice.discardBody")}
        confirmLabel={t("memories.voice.discard")}
        onClose={() => setDiscarding(false)}
        onConfirm={onDiscard}
      />
    </form>
  );
}

// ---------------------------------------------------------------- one saved recording
/** Plays a local copy. Recordings made in Chrome carry no length, so it is worked out on load. */
function SoundPlayer({ src, label, autoPlay }: { src: string; label: string; autoPlay?: boolean }) {
  return (
    // eslint-disable-next-line jsx-a11y/media-has-caption -- the family types a transcript, shown as text beside the player
    <audio
      controls
      src={src}
      aria-label={label}
      className="h-14 w-full"
      onLoadedMetadata={(e) => {
        const a = e.currentTarget;
        const begin = () => {
          if (autoPlay) void a.play().catch(() => undefined);
        };
        if (Number.isFinite(a.duration)) return begin();
        const measured = () => {
          if (!Number.isFinite(a.duration)) return;
          a.removeEventListener("durationchange", measured);
          a.currentTime = 0;
          begin();
        };
        a.addEventListener("durationchange", measured);
        a.currentTime = 1e7; // seeking past the end makes the browser find the real length
      }}
    />
  );
}

function Recording({ doc }: { doc: DocumentOut }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const members = useMembers(treeId);
  const [sound, setSound] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const url = useObjectUrl(sound);
  const by = members.data?.find((m) => m.user_id === doc.created_by)?.display_name;
  const date = new Date(doc.created_at).toLocaleDateString(i18n.language, { day: "numeric", month: "long", year: "numeric" });
  const listen = async () => {
    setLoading(true);
    setError(null);
    try {
      setSound((await fetchDocumentFile(treeId, doc.id, "stream")).blob);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };
  return (
    <li className="card space-y-3 p-4">
      <div>
        <h3 className="text-lg font-semibold break-words">{doc.title}</h3>
        <p className="text-base text-ink-muted">{by ? t("memories.voice.savedBy", { name: by, date }) : t("memories.voice.savedOn", { date })}</p>
        <div className="mt-1">
          <RecordPrivacyBadge level={doc.privacy_level} />
        </div>
      </div>
      {url ? (
        <SoundPlayer src={url} label={doc.title} autoPlay />
      ) : (
        doc.variants?.includes("stream") && (
          <Button variant="secondary" className={BIG} loading={loading} icon={<Play className="size-5" aria-hidden />} onClick={() => void listen()} aria-label={t("memories.voice.listenTo", { title: doc.title })}>
            {t("memories.voice.listen")}
          </Button>
        )
      )}
      <ErrorAlert error={error} />
      <Transcript doc={doc} />
      <Link to={`/t/${treeId}/documents/${doc.id}`} className={buttonClass("ghost", "md", `${BIG} underline`)} aria-label={t("memories.voice.moreFor", { title: doc.title })}>
        {doc.can_edit_sharing ? t("memories.voice.manage") : t("memories.voice.more")}
      </Link>
    </li>
  );
}

function Transcript({ doc }: { doc: DocumentOut }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const update = useUpdateDocument(treeId, doc.id);
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const editRef = useRef<HTMLButtonElement>(null);
  const canEdit = !!doc.can_edit_details && !!doc.variants?.includes("stream");
  useLeaveWarning(draft !== null && draft !== (doc.transcript ?? ""));
  const close = () => {
    setDraft(null);
    requestAnimationFrame(() => editRef.current?.focus());
  };
  if (draft !== null)
    return (
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate(
            { transcript: draft.trim() || null },
            {
              onSuccess: () => {
                setStatus(t("memories.transcript.saved"));
                close();
              },
            },
          );
        }}
      >
        <Field label={<span className="text-base">{t("memories.transcript.label")}</span>} hint={<span className="text-base">{t("memories.transcript.hint")}</span>}>
          {(p) => <TextArea {...p} autoFocus rows={8} maxLength={100_000} className="text-base leading-relaxed" value={draft} onChange={(e) => setDraft(e.target.value)} />}
        </Field>
        <ErrorAlert error={update.error} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" className={BIG} loading={update.isPending}>
            {t("memories.transcript.save")}
          </Button>
          <Button variant="secondary" className={BIG} onClick={close}>
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    );
  return (
    <div className="space-y-2">
      {doc.transcript && (
        <div className="rounded-lg bg-parchment-deep p-3">
          <h4 className="text-base font-semibold">{t("memories.transcript.label")}</h4>
          <p className="mt-1 text-base leading-relaxed break-words whitespace-pre-wrap">{doc.transcript}</p>
        </div>
      )}
      {canEdit && (
        <Button ref={editRef} variant="ghost" className={BIG} icon={<PencilLine className="size-5" aria-hidden />} onClick={() => setDraft(doc.transcript ?? "")}>
          {doc.transcript ? t("memories.transcript.edit") : t("memories.transcript.add")}
        </Button>
      )}
      <LiveRegion message={status} />
    </div>
  );
}
