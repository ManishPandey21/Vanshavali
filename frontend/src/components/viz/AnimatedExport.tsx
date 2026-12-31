import { formatDay, formatMoment } from "../../lib/dates";
import { errorText } from "../../lib/errorText";
import { Perm } from "../../lib/permissions";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Film, Trash2, X } from "lucide-react";
import type { ChartType, RenderJobOut, RenderSettings } from "../../api/types";
import { ApiError, saveBlob } from "../../api/client";
import { fetchRenderArtifact, useCancelRenderJob, useCreateRenderJob, useDeleteRenderJob, useRenderJobs, useRenderPoster } from "../../api/hooks/viz";
import { useTreeCtx } from "../../lib/tree-context";
import { Button } from "../ui/Button";
import { ErrorAlert, LiveRegion } from "../ui/feedback";
import { Checkbox, Field, Fieldset, Select, TextInput } from "../ui/form";
import { Badge } from "../ui/Badge";

type Theme = NonNullable<RenderSettings["theme"]>;
type Language = NonNullable<RenderSettings["locale"]>;
const THEMES: Theme[] = ["heritage", "dusk", "minimal"];
const LANGUAGES: Language[] = ["en", "hi"];
/** What a film leaves out or shows in less detail, most important first; the counts come from the server. */
const NOTES = ["people_summarised", "people_left_out", "lives_left_out", "events_left_out", "photos_left_out", "without_dates", "minors_left_out", "minors_unnamed", "living_left_out", "living_name_only", "age_unknown"] as const;

/**
 * Animated export (a film made by the server's render worker). The video is built from
 * what *you* can see, and shows living people by name only and no children unless someone who manages
 * privacy asks for more (ADR-0052); it is an extra — the chart and its text alternative remain the accessible view.
 */
/** Films in which the family grows have music of their own; lives and life stories are silent (ADR-0055 §4). */
const GROWS: ReadonlySet<ChartType> = new Set(["family_tree", "fan", "pedigree"]);

export function AnimatedExport({ chartType, settings, disabledReason }: { chartType: ChartType; settings: Partial<RenderSettings>; disabledReason?: string | null }) {
  const { t, i18n } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const managesPrivacy = can(Perm.PRIVACY_MANAGE);
  const jobs = useRenderJobs(treeId);
  const create = useCreateRenderJob(treeId);
  const [theme, setTheme] = useState<Theme>("heritage");
  const [locale, setLocale] = useState<Language>(i18n.language?.startsWith("hi") ? "hi" : "en");
  const [living, setLiving] = useState(false);
  const [minors, setMinors] = useState(false);
  const [music, setMusic] = useState(true);
  const [title, setTitle] = useState("");
  const [output, setOutput] = useState<"poster" | "mp4">("poster");
  const mine = (jobs.data ?? []).filter((j) => j.chart_type === chartType && j.mine).slice(0, 4);
  const unavailable = create.error instanceof ApiError && create.error.code === "render_unavailable";
  const submit = () =>
    create.mutate({ chart_type: chartType, output, settings: { ...settings, theme, locale, title: title.trim() || null, ...(GROWS.has(chartType) ? { music } : {}), ...(managesPrivacy ? { include_living_details: living, include_minors: minors } : {}) } as RenderSettings });
  return (
    <section className="card space-y-3 p-4" aria-labelledby={`anim-${chartType}`}>
      <h2 id={`anim-${chartType}`} className="flex items-center gap-2 font-semibold">
        <Film className="size-4" aria-hidden /> {t("render.title")}
      </h2>
      <p className="text-sm text-ink-muted">{t("render.hint")}</p>
      <div className="grid grid-cols-1 gap-3">
        <Field label={t("render.output")}>
          {(p) => (
            <Select {...p} value={output} onChange={(e) => setOutput(e.target.value as "poster" | "mp4")}>
              <option value="poster">{t("render.outputPoster")}</option>
              <option value="mp4">{t("render.outputMp4")}</option>
            </Select>
          )}
        </Field>
        <Field label={t("render.theme")}>
          {(p) => (
            <Select {...p} value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
              {THEMES.map((th) => (
                <option key={th} value={th}>
                  {t(`render.themes.${th}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("render.language")} hint={t("render.languageHint")}>
          {(p) => (
            <Select {...p} value={locale} onChange={(e) => setLocale(e.target.value as Language)}>
              {LANGUAGES.map((l) => (
                <option key={l} value={l} lang={l}>
                  {t(`render.languages.${l}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("render.videoTitle")} hint={t("render.videoTitleHint")}>
          {(p) => <TextInput {...p} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
      </div>
      {output === "mp4" && GROWS.has(chartType) && <Checkbox label={t("render.music")} hint={t("render.musicHint")} checked={music} onChange={setMusic} />}
      {managesPrivacy ? (
        <Fieldset legend={t("render.people")} description={t("render.careful")}>
          <div className="space-y-3">
            <Checkbox label={t("render.livingDetails")} hint={t("render.livingDetailsHint")} checked={living} onChange={setLiving} />
            <Checkbox label={t("render.minors")} hint={t("render.minorsHint")} checked={minors} onChange={setMinors} />
          </div>
        </Fieldset>
      ) : (
        <p className="text-sm text-ink-muted">{t("render.careful")}</p>
      )}
      {disabledReason && <p className="text-sm text-ink-muted">{disabledReason}</p>}
      <Button icon={<Film className="size-4" aria-hidden />} onClick={submit} loading={create.isPending} disabled={!!disabledReason}>
        {output === "poster" ? t("render.createPreview") : t("render.createVideo")}
      </Button>
      {unavailable ? <p role="alert" className="text-sm text-ink-muted">{t("render.unavailable")}</p> : <ErrorAlert error={create.error} />}
      {mine.length > 0 && (
        <ul className="space-y-3" aria-label={t("render.recent")}>
          {mine.map((j) => (
            <RenderJobRow key={j.id} job={j} />
          ))}
        </ul>
      )}
    </section>
  );
}

function RenderJobRow({ job }: { job: RenderJobOut }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const poster = (job.artifacts ?? []).find((a) => a.kind === "poster_png");
  const video = (job.artifacts ?? []).find((a) => a.kind === "video_mp4");
  const img = useRenderPoster(treeId, job.id, job.expired ? undefined : poster?.id);
  const cancel = useCancelRenderJob(treeId);
  const del = useDeleteRenderJob(treeId);
  const [downloading, setDownloading] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const ready = job.status === "succeeded" && !job.expired;
  const active = job.status === "queued" || job.status === "running";
  const download = async () => {
    if (!video) return;
    setDownloading(true);
    setErr(null);
    try {
      const { blob, filename } = await fetchRenderArtifact(treeId, job.id, video.id);
      saveBlob(blob, filename ?? `vanshavali-${job.chart_type}.mp4`);
    } catch (e) {
      setErr(e);
    } finally {
      setDownloading(false);
    }
  };
  const notes = NOTES.filter((n) => (job.notes?.[n] ?? 0) > 0);
  const tone = job.status === "succeeded" ? "green" : job.status === "failed" ? "red" : "stone";
  return (
    <li className="rounded-lg border border-stone-200 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm">
          <Badge tone={tone}>{t(`enum.renderStatus.${job.status}`)}</Badge>
          {t(`render.output_${job.output}`)} · {formatMoment(job.created_at, i18n.language)}
        </span>
        <span className="flex gap-1">
          {active && (
            <Button size="sm" variant="ghost" icon={<X className="size-3.5" aria-hidden />} onClick={() => cancel.mutate(job.id)}>
              {t("render.cancel")}
            </Button>
          )}
          {video && ready && (
            <Button size="sm" variant="secondary" icon={<Download className="size-3.5" aria-hidden />} loading={downloading} onClick={download}>
              {t("render.downloadMp4")}
            </Button>
          )}
          {!active && (
            <button type="button" className="rounded p-1.5 text-red-800 hover:bg-red-50" aria-label={t("render.delete")} onClick={() => del.mutate(job.id)}>
              <Trash2 className="size-4" aria-hidden />
            </button>
          )}
        </span>
      </div>
      {active && (
        <div className="mt-2">
          <progress className="w-full" max={100} value={job.progress} aria-label={t("render.progress")} />
          <LiveRegion message={t("render.progressValue", { value: job.progress })} />
        </div>
      )}
      {job.status === "failed" && (
        <p className="mt-1 text-sm text-red-800">{t("render.failed", { reason: errorText({ status: 422, code: job.error_code ?? "render_failed", message: job.error_message ?? "" }) })}</p>
      )}
      {job.status === "withdrawn" && <p className="mt-1 text-sm text-ink-muted">{t("render.withdrawn")}</p>}
      {job.status === "succeeded" && job.expired && <p className="mt-1 text-sm text-ink-muted">{t("render.expired")}</p>}
      {img.data && <img src={img.data} alt={t("render.posterAlt")} className="mt-2 w-full max-w-md rounded border border-stone-200" />}
      {ready && notes.length > 0 && (
        <div className="mt-2 text-sm">
          <h3 className="font-semibold">{t("render.notShown")}</h3>
          <ul className="list-disc pl-5 text-ink-muted">
            {notes.map((n) => (
              <li key={n}>{t(`render.notes.${n}`, { count: job.notes![n] })}</li>
            ))}
          </ul>
        </div>
      )}
      {ready && job.expires_at && <p className="mt-2 text-sm text-ink-muted">{t("render.kept", { date: formatDay(job.expires_at, i18n.language) })}</p>}
      <ErrorAlert error={err || cancel.error || del.error} />
    </li>
  );
}
