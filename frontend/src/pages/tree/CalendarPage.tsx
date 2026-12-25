import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Copy, Moon, Sun } from "lucide-react";
import type { CalendarEntryOut } from "../../api/types";
import { useCalendarFeed, useCalendarSettings, useCreateCalendarFeed, useFamilyCalendar, useRevokeCalendarFeed } from "../../api/hooks/calendar";
import { dateLocale, daysAway, daysUntil } from "../../lib/daysAway";
import { familyDateLabel } from "../../lib/dateWords";
import { useTreeCtx } from "../../lib/tree-context";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { EmptyState, ErrorAlert, ListSkeleton, LiveRegion, PageHeader } from "../../components/ui/feedback";
import { Checkbox } from "../../components/ui/form";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Beyond a month, "in 47 days" helps nobody: the date says it better. */
const NEAR_DAYS = 31;
const TAP = "min-h-11! text-base!";
const sentence = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
const midnight = (day: string) => new Date(`${day}T00:00:00`);
const EARLIEST = -4;
const LATEST = 3;

/**
 * The calendar opens on today and runs to the end of the month after next. "Later" and "Earlier"
 * move by three whole months, and never repeat or skip a day (ADR-0046 §6).
 */
export function windowAt(offset: number, now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth() + offset * 3;
  const today = new Date(y, now.getMonth(), now.getDate());
  if (offset === 0) return { from: iso(today), to: iso(new Date(y, m + 3, 0)) };
  if (offset > 0) return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 3, 0)) };
  const yesterday = new Date(y, now.getMonth(), now.getDate() - 1);
  const end = offset === -1 ? yesterday : new Date(y, m + 4, 0);
  return { from: iso(new Date(y, m + 1, 1)), to: iso(end) };
}

/**
 * The family calendar (ADR-0022 §5): birthdays, anniversaries and remembrance days from today, by the
 * Gregorian date and, for an offered convention, by tithi. Only what you may see. While tithi days
 * are not offered the page does not mention them (ADR-0046 §4); a tree admin reads why in settings.
 */
export function CalendarPage() {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const [status, setStatus] = useState("");
  const settings = useCalendarSettings(treeId);
  const tithi = !!settings.data?.lunar_enabled && settings.data.conventions.some((c) => c.offered);
  // the first look waits for all of it, so the card below does not jump when the days arrive (item 63)
  const first = windowAt(0);
  const days = useFamilyCalendar(treeId, first.from, first.to);
  const feed = useCalendarFeed(treeId);
  const waiting = [settings, days, feed].some((q) => q.isLoading && !q.isFetched); // a part that failed says so itself
  return (
    <div className="space-y-8">
      <PageHeader title={t("calendar.title")} subtitle={t(tithi ? "calendar.subtitleTithi" : "calendar.subtitle")} />
      <LiveRegion message={status} />
      {waiting ? (
        <ListSkeleton />
      ) : (
        <>
          <CalendarList tithi={tithi} />
          <FeedSection tithi={tithi} onStatus={setStatus} />
        </>
      )}
    </div>
  );
}

function CalendarList({ tithi }: { tithi: boolean }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const [offset, setOffset] = useState(0);
  const w = windowAt(offset);
  const cal = useFamilyCalendar(treeId, w.from, w.to);
  const settings = useCalendarSettings(treeId);
  const lang = dateLocale(i18n.language);
  const months = useMemo(() => {
    const groups = new Map<string, CalendarEntryOut[]>();
    for (const e of cal.data?.entries ?? []) {
      const key = e.day.slice(0, 7);
      groups.set(key, [...(groups.get(key) ?? []), e]);
    }
    return [...groups.entries()];
  }, [cal.data]);
  const monthYear = (day: string) => midnight(day).toLocaleDateString(lang, { month: "long", year: "numeric" });
  const from = offset === 0 ? t("calendar.fromToday") : monthYear(w.from);
  const range = monthYear(w.from) === monthYear(w.to) ? monthYear(w.from) : `${from} – ${monthYear(w.to)}`;
  const byTithi = cal.data?.entries.some((e) => e.basis === "lunar");
  const cityLabel = (key: string | null | undefined) => settings.data?.cities.find((c) => c.key === key)?.label ?? key;
  const convLabel = (key: string | null | undefined) => settings.data?.conventions.find((c) => c.key === key)?.label ?? key;
  return (
    <section aria-labelledby="cal-list" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="cal-list" className="font-display text-xl font-semibold">
          {range}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button className={TAP} variant="secondary" icon={<ChevronLeft className="size-4" aria-hidden />} onClick={() => setOffset(offset - 1)} disabled={offset <= EARLIEST}>
            {t("calendar.earlier")}
          </Button>
          {offset !== 0 && (
            <Button className={TAP} variant="secondary" onClick={() => setOffset(0)}>
              {t("calendar.backToToday")}
            </Button>
          )}
          <Button className={TAP} variant="secondary" icon={<ChevronRight className="size-4" aria-hidden />} onClick={() => setOffset(offset + 1)} disabled={offset >= LATEST}>
            {t("calendar.later")}
          </Button>
        </div>
      </div>
      {cal.isLoading && <ListSkeleton />}
      <ErrorAlert error={cal.error} />
      {cal.data && months.length === 0 && <EmptyState title={t("calendar.empty")}>{t(tithi ? "calendar.emptyHintTithi" : "calendar.emptyHint")}</EmptyState>}
      {months.map(([month, entries]) => (
        <div key={month} className="space-y-2">
          <h3 className="text-lg font-semibold">
            {new Date(`${month}-01T00:00:00`).toLocaleDateString(lang, { month: "long", year: "numeric" })}
          </h3>
          <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {entries.map((e) => (
              <li key={`${e.event_id}-${e.day}-${e.basis}`} className="flex gap-3 p-3">
                <div className="w-12 shrink-0 text-center">
                  <p className="font-display text-xl font-semibold leading-none">{new Date(`${e.day}T00:00:00`).getDate()}</p>
                  <p className="text-sm text-ink-muted">{new Date(`${e.day}T00:00:00`).toLocaleDateString(lang, { weekday: "short" })}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {e.person_id ? (
                      <Link className="text-kumkum-900 hover:underline" to={`/t/${treeId}/people/${e.person_id}?tab=events`}>
                        {familyDateLabel(e, t)}
                      </Link>
                    ) : (
                      familyDateLabel(e, t)
                    )}
                    {e.anniversary ? <span className="ml-2 text-base font-normal text-ink-muted">({t("reminders.nth", { count: e.anniversary })})</span> : null}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-base text-ink-muted">
                    {Math.abs(daysUntil(e.day)) <= NEAR_DAYS && (
                      <strong className={daysUntil(e.day) === 0 ? "text-kumkum-800" : "text-ink"}>{sentence(daysAway(t, daysUntil(e.day)))}</strong>
                    )}
                    <span>{t(`enum.reminderKind.${e.kind}`)}</span>
                    {e.basis === "lunar" ? (
                      <Badge tone="violet" icon={<Moon className="size-3" aria-hidden />}>
                        {e.lunar_label}
                      </Badge>
                    ) : byTithi ? (
                      <Badge tone="stone" icon={<Sun className="size-3" aria-hidden />}>
                        {t("calendar.solar")}
                      </Badge>
                    ) : null}
                  </div>
                  {e.basis === "lunar" && (
                    <p className="mt-1 text-sm text-ink-muted">
                      {t(`calendar.basis.${e.rule ?? "sunrise"}`, { convention: convLabel(e.convention), city: cityLabel(e.city) })}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function FeedSection({ tithi, onStatus }: { tithi: boolean; onStatus: (s: string) => void }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const feed = useCalendarFeed(treeId);
  const create = useCreateCalendarFeed(treeId);
  const revoke = useRevokeCalendarFeed(treeId);
  const [names, setNames] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const f = feed.data;
  const make = () =>
    create.mutate(names, {
      onSuccess: (r) => {
        setUrl(r.url ?? null);
        onStatus(t("calendar.feedCreated"));
      },
    });
  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      onStatus(t("calendar.copied"));
    } catch {
      onStatus(t("calendar.copyFailed"));
    }
  };
  return (
    <section aria-labelledby="feed-title" className="card space-y-3 p-5">
      <h2 id="feed-title" className="font-display text-xl font-semibold">
        {t("calendar.feedTitle")}
      </h2>
      <p className="max-w-[70ch] text-base text-ink-muted">{t("calendar.feedHint")}</p>
      <ErrorAlert error={feed.error || create.error || revoke.error} />
      {f?.active && (
        <p className="text-base">
          {t("calendar.feedActive", {
            date: f.created_at ? new Date(f.created_at).toLocaleDateString(dateLocale(i18n.language)) : "",
          })}{" "}
          {f.include_names ? t("calendar.feedWithNames") : t("calendar.feedMinimal")}
        </p>
      )}
      {url && (
        <div className="space-y-2 rounded-lg bg-haldi-100 p-3">
          <label htmlFor="feed-url" className="text-base font-medium">
            {t("calendar.feedUrl")}
          </label>
          <div className="flex flex-wrap gap-2">
            <input id="feed-url" className="input min-w-0 flex-1 font-mono text-sm" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
            <Button className={TAP} variant="secondary" icon={<Copy className="size-3.5" aria-hidden />} onClick={copy}>
              {t("calendar.copy")}
            </Button>
          </div>
          <p className="text-base text-ink-muted">{t("calendar.feedUrlOnce")}</p>
        </div>
      )}
      <Checkbox label={t(tithi ? "calendar.includeNamesTithi" : "calendar.includeNames")} hint={t("calendar.includeNamesHint")} checked={names} onChange={setNames} />
      <div className="flex flex-wrap gap-2">
        <Button loading={create.isPending} onClick={make}>
          {f?.active ? t("calendar.replaceFeed") : t("calendar.createFeed")}
        </Button>
        {f?.active && (
          <Button
            variant="ghost"
            loading={revoke.isPending}
            onClick={() =>
              revoke.mutate(undefined, {
                onSuccess: () => {
                  setUrl(null);
                  onStatus(t("calendar.feedRevoked"));
                },
              })
            }
          >
            {t("calendar.revokeFeed")}
          </Button>
        )}
      </div>
    </section>
  );
}
