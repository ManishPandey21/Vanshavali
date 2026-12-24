import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Mail } from "lucide-react";
import type { DigestIn } from "../../api/types";
import { useChannels, useDigest, useDigestPreview, useSetDigest } from "../../api/hooks/reminders";
import { dateLocale } from "../../lib/daysAway";
import { deviceTimezone } from "../../lib/timezone";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ErrorAlert, LiveRegion, Spinner } from "../ui/feedback";
import { Checkbox, Field, Fieldset, Select } from "../ui/form";
import { Switch } from "./Switch";

type LetterChannel = NonNullable<DigestIn["channels"]>[number];
const CHANNELS: LetterChannel[] = ["email", "whatsapp"];

/** The weekly family letter: off until you ask, one day a week, with a sample to look at first (ADR-0046 §1). */
export function FamilyLetterCard({ treeId }: { treeId: string }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const digest = useDigest(treeId);
  const channels = useChannels();
  const set = useSetDigest(treeId);
  const [status, setStatus] = useState("");
  const [sample, setSample] = useState(false);
  const d = digest.data;
  const on = set.isPending ? set.variables.enabled : (d?.enabled ?? false);
  const offered = CHANNELS.filter((c) => (channels.data ? channels.data[c] : c === "email"));
  const chosen: LetterChannel[] = d?.channels?.filter((c) => offered.includes(c)) ?? [];
  const save = (change: Partial<DigestIn>) =>
    set.mutate(
      { enabled: d?.enabled ?? false, weekday: d?.weekday ?? 6, channels: chosen.length ? chosen : ["email"], timezone: deviceTimezone(), ...change },
      { onSuccess: (r) => setStatus(t(r.enabled ? "digest.letter.saved" : "digest.letter.turnedOff")) },
    );
  // 1 January 2024 was a Monday
  const weekday = (n: number) => new Date(2024, 0, 1 + n).toLocaleDateString(dateLocale(i18n.language), { weekday: "long" });
  return (
    <section aria-labelledby={`${id}-t`} className="card space-y-3 p-4">
      <div className="flex items-start justify-between gap-4">
        <h2 id={`${id}-t`} className="flex items-start gap-2 text-lg font-semibold">
          <Mail className="mt-1 size-5 shrink-0 text-kumkum-700" aria-hidden />
          {t("digest.letter.title")}
        </h2>
        <Switch checked={on} disabled={!d || set.isPending} onChange={(enabled) => save({ enabled })} labelledBy={`${id}-t`} describedBy={`${id}-h`} />
      </div>
      <p id={`${id}-h`} className="text-base text-ink-muted">
        {t("digest.letter.hint")}
      </p>
      {d?.enabled && (
        <div className="space-y-3">
          <div className="max-w-xs">
            <Field label={t("digest.letter.day")}>
              {(p) => (
                <Select {...p} className="input min-h-11 text-base!" value={d.weekday} disabled={set.isPending} onChange={(e) => save({ weekday: Number(e.target.value) })}>
                  {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {weekday(n)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          {offered.length > 1 && (
            <Fieldset legend={t("digest.letter.how")} description={t("digest.letter.whatsappHint")}>
              <div className="flex flex-wrap gap-4">
                {offered.map((c) => (
                  <Checkbox
                    key={c}
                    label={t(`enum.channel.${c}`)}
                    checked={chosen.includes(c)}
                    disabled={set.isPending || (chosen.length === 1 && chosen[0] === c)}
                    onChange={(v) => save({ channels: v ? [...chosen, c] : chosen.filter((x) => x !== c) })}
                  />
                ))}
              </div>
            </Fieldset>
          )}
          {d.next_at && (
            <p className="text-base font-medium">
              {t("digest.letter.next", { date: new Date(d.next_at).toLocaleDateString(dateLocale(i18n.language), { weekday: "long", day: "numeric", month: "long", timeZone: d.timezone }) })}
            </p>
          )}
        </div>
      )}
      <Button variant="secondary" className="min-h-11! text-base!" onClick={() => setSample(true)}>
        {t("digest.letter.sample")}
      </Button>
      <ErrorAlert error={digest.error || set.error} />
      <LiveRegion message={status} />
      {sample && <SampleDialog treeId={treeId} onClose={() => setSample(false)} />}
    </section>
  );
}

function SampleDialog({ treeId, onClose }: { treeId: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const preview = useDigestPreview(treeId, i18n.language.startsWith("hi") ? "hi" : "en", true);
  const p = preview.data;
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("digest.sample.title")}
      description={t("digest.sample.hint")}
      footer={
        <Button className="min-h-11! text-base!" onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      {preview.isLoading && <Spinner />}
      <ErrorAlert error={preview.error} />
      {p && (
        <article className="space-y-4 rounded-xl border border-stone-300 bg-parchment p-4 text-base" aria-label={p.subject}>
          <p className="font-display text-xl font-semibold">{p.subject}</p>
          <p>{p.greeting}</p>
          {p.nothing_to_say && <p>{t("digest.sample.quiet")}</p>}
          {p.sections.map((s) => (
            <div key={s.kind}>
              <h3 className="font-semibold text-kumkum-900">{s.title}</h3>
              <ul className="list-disc space-y-1 pl-5">
                {s.items.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
          {p.question && !p.nothing_to_say && (
            <div>
              <h3 className="font-semibold text-kumkum-900">{t("digest.sample.question")}</h3>
              <p>{p.question.text}</p>
              <Link className="inline-flex min-h-11 items-center text-kumkum-800 underline" to={`/t/${treeId}/people/${p.question.person_id}`}>
                {t("digest.sample.answer")}
              </Link>
            </div>
          )}
        </article>
      )}
    </Dialog>
  );
}
