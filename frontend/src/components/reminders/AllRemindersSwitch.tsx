import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BellRing } from "lucide-react";
import { useAllReminders, useSetAllReminders } from "../../api/hooks/reminders";
import { dateLocale } from "../../lib/daysAway";
import { deviceTimezone } from "../../lib/timezone";
import { ErrorAlert, LiveRegion } from "../ui/feedback";
import { Switch } from "./Switch";

/**
 * One switch for every family birthday, wedding anniversary and barsi you can see, now and later
 * (ADR-0046 §2). Self-contained: mount it anywhere with a tree id. `compact` drops the frame and the
 * settings link, for onboarding.
 */
export function AllRemindersSwitch({ treeId, compact = false }: { treeId: string; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const all = useAllReminders(treeId);
  const set = useSetAllReminders(treeId);
  const [status, setStatus] = useState("");
  const data = all.data;
  const on = set.isPending ? set.variables.on : (data?.on ?? false);
  const change = (next: boolean) =>
    set.mutate({ on: next, timezone: deviceTimezone() }, { onSuccess: (r) => setStatus(t(r.on ? "digest.all.turnedOn" : "digest.all.turnedOff")) });
  const time = data ? new Date(2000, 0, 1, data.send_hour).toLocaleTimeString(dateLocale(i18n.language), { hour: "numeric", minute: "2-digit", ...(i18n.language.startsWith("hi") ? { dayPeriod: "long" } : {}) }) : "";
  const how = data ? new Intl.ListFormat(i18n.language).format(data.channels.map((c) => t(`digest.by.${c}`))) : "";
  return (
    <section aria-labelledby={`${id}-t`} className={compact ? "space-y-2" : "card space-y-2 p-4"}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <h2 id={`${id}-t`} className="flex min-w-0 flex-1 basis-40 items-start gap-2 text-lg font-semibold">
          <BellRing className="mt-1 size-5 shrink-0 text-kumkum-700" aria-hidden />
          {t("digest.all.title")}
        </h2>
        {/* a setting that could not be fetched is not known: neither "On" nor "Off" is claimed */}
        {!(all.error && !data) && <Switch checked={on} disabled={!data || set.isPending} onChange={change} labelledBy={`${id}-t`} describedBy={`${id}-h`} />}
      </div>
      <p id={`${id}-h`} className="max-w-[70ch] text-base text-ink-muted">
        {t("digest.all.hint")}
      </p>
      {data?.on && (
        <p className="text-base font-medium">
          {data.dates > 0 ? t("digest.all.covers", { count: data.dates }) : t("digest.all.coversNone")} {t("digest.all.how", { how, time })}
        </p>
      )}
      {!compact && data?.on && (
        <Link className="inline-flex min-h-11 items-center text-base text-kumkum-800 underline" to={`/t/${treeId}/reminders#reminder-settings`}>
          {t("digest.all.change")}
        </Link>
      )}
      <ErrorAlert error={all.error || set.error} />
      <LiveRegion message={status} />
    </section>
  );
}
