import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Bell, BellOff, ChevronDown, Phone, Send, Trash2 } from "lucide-react";
import type { NotificationChannel, PreferenceOut } from "../../api/types";
import {
  useAddContact,
  useAllReminders,
  useChannels,
  useContacts,
  useCreateReminder,
  useDeleteContact,
  useDeleteReminder,
  useDeliveryHistory,
  useDigest,
  usePreferences,
  useReminders,
  useSavePreferences,
  useTestReminder,
  useUpcoming,
  useUpdateReminder,
  useVerifyContact,
} from "../../api/hooks/reminders";
import { goTo } from "../../lib/motion";
import { deviceTimezone } from "../../lib/timezone";
import { dateLocale, daysAway, daysUntil } from "../../lib/daysAway";
import { familyDateLabel } from "../../lib/dateWords";
import { useTreeCtx } from "../../lib/tree-context";
import { Button } from "../../components/ui/Button";
import { EmptyState, ErrorAlert, ListSkeleton, LiveRegion, PageHeader, Spinner } from "../../components/ui/feedback";
import { Checkbox, Field, Fieldset, Select, TextInput } from "../../components/ui/form";
import { Badge } from "../../components/ui/Badge";
import { AllRemindersSwitch } from "../../components/reminders/AllRemindersSwitch";
import { ChannelChoice, useReachable } from "../../components/reminders/ChannelChoice";
import { FamilyLetterCard } from "../../components/reminders/FamilyLetterCard";
import { LEAD_PRESETS } from "../../components/events/ReminderControl";

const TIMEZONES = ["Asia/Kolkata", "Asia/Kathmandu", "Asia/Dubai", "Asia/Singapore", "Europe/London", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC"];
/** Comfortable to read and to tap (ADR-0046 §6). */
const TAP = "min-h-11! text-base!";
const CHANNELS: NotificationChannel[] = ["email", "sms", "whatsapp"];

/** Your reminders for this tree: two switches and the coming dates; how, when and what was sent below, closed. */
export function RemindersPage() {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const [status, setStatus] = useState("");
  // the page is shown when its parts are here, so no switch moves away from under a finger (item 63)
  const parts = [useAllReminders(treeId), useDigest(treeId), useUpcoming(treeId, 30, "tree"), useReminders(treeId), usePreferences(treeId), useContacts()];
  const waiting = parts.some((q) => q.isLoading && !q.isFetched); // a part that failed says so itself
  return (
    <div className="space-y-8">
      <PageHeader title={t("reminders.pageTitle")} subtitle={t("reminders.pageSubtitle")} />
      <LiveRegion message={status} />
      {waiting ? (
        <ListSkeleton />
      ) : (
        <>
          <PausedNotice onStatus={setStatus} />
          <div className="grid gap-4 lg:grid-cols-2">
            <AllRemindersSwitch treeId={treeId} />
            <FamilyLetterCard treeId={treeId} />
          </div>
          <UpcomingSection onStatus={setStatus} />
          <MyReminders onStatus={setStatus} />
          <HowAndWhen onStatus={setStatus} />
        </>
      )}
    </div>
  );
}

type StatusFn = (s: string) => void;

/** Everything is paused: said at the top, because the setting itself is folded away. */
function PausedNotice({ onStatus }: { onStatus: StatusFn }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const prefs = usePreferences(treeId);
  const save = useSavePreferences(treeId);
  const p = prefs.data;
  if (!p?.exists || p.enabled) return null;
  const start = () =>
    save.mutate(
      { enabled: true, channels: p.channels, timezone: p.timezone, send_hour: p.send_hour, default_lead_days: p.default_lead_days },
      { onSuccess: () => onStatus(t("reminders.prefsSaved")) },
    );
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-haldi-300 bg-haldi-100/60 px-4 py-3 text-base">
      <BellOff className="size-5 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 basis-52">{t("reminders.allPaused")}</p>
      <Button variant="secondary" loading={save.isPending} onClick={start}>
        {t("reminders.startAgain")}
      </Button>
      <ErrorAlert error={save.error} />
    </div>
  );
}

/**
 * How reminders come, when, to which number, and what was sent: one section, closed until it is
 * wanted. Links lead into it: #reminder-settings, and #my-number from a channel that has no number.
 */
function HowAndWhen({ onStatus }: { onStatus: StatusFn }) {
  const { t } = useTranslation();
  const { hash, key, state } = useLocation();
  const wanted = hash === "#my-number" || hash === "#reminder-settings";
  const [open, setOpen] = useState(wanted);
  const [used, setUsed] = useState(wanted); // kept once opened, so closing it loses nothing typed
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!wanted) return;
    setOpen(true);
    setUsed(true);
    // its parts are drawn in the next frame, and may still wait for an answer
    let tries = 0;
    let timer = 0;
    const find = () => {
      const target = hash === "#my-number" ? box.current?.querySelector<HTMLElement>("#my-number input[type=tel]") : box.current?.querySelector("summary");
      if (target) goTo(target);
      else if (tries++ < 20) timer = window.setTimeout(find, 100);
    };
    timer = window.setTimeout(find, 50);
    return () => window.clearTimeout(timer);
  }, [hash, key, wanted]);
  return (
    <details
      ref={box}
      id="reminder-settings"
      className="card group"
      open={open}
      onToggle={(e) => {
        setOpen(e.currentTarget.open);
        if (e.currentTarget.open) setUsed(true);
      }}
    >
      <summary className="flex min-h-14 cursor-pointer list-none scroll-mt-24 items-center gap-3 rounded-xl p-4 [&::-webkit-details-marker]:hidden">
        <div className="flex-1">
          <h2 className="font-display text-xl font-semibold">{t("reminders.howWhen")}</h2>
          <span className="block text-base text-ink-muted">{t("reminders.howWhenHint")}</span>
        </div>
        <ChevronDown className="size-6 shrink-0 text-kumkum-700 group-open:rotate-180" aria-hidden />
      </summary>
      {used && (
        <div className="divide-y divide-stone-200 px-4 *:py-5">
          <PreferencesSection onStatus={onStatus} />
          <ContactsSection key={String((state as { channel?: string } | null)?.channel ?? "")} wanted={(state as { channel?: NotificationChannel } | null)?.channel} onStatus={onStatus} />
          <HistorySection />
        </div>
      )}
    </details>
  );
}

function UpcomingSection({ onStatus }: { onStatus: StatusFn }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const [days, setDays] = useState(30);
  const upcoming = useUpcoming(treeId, days, "tree");
  const create = useCreateReminder(treeId);
  return (
    <section aria-labelledby="up-title" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id="up-title" className="font-display text-xl font-semibold">
          {t("reminders.upcoming")}
        </h2>
        <Field label={t("reminders.window")}>
          {(p) => (
            <Select {...p} className={TAP} value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[7, 30, 90, 365].map((d) => (
                <option key={d} value={d}>
                  {t("reminders.nextDays", { count: d })}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {upcoming.isLoading && <ListSkeleton />}
      <ErrorAlert error={upcoming.error || create.error} />
      {upcoming.data && upcoming.data.length === 0 && <EmptyState title={t("reminders.noneUpcoming")}>{t("reminders.noneUpcomingHint")}</EmptyState>}
      <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
        {upcoming.data?.map((u) => (
          <li key={`${u.event_id}-${u.occurrence_date}`} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div>
              <p className="font-semibold">
                {familyDateLabel(u, t)}
                {u.anniversary ? <span className="ml-2 text-base font-normal text-ink-muted">({t("reminders.nth", { count: u.anniversary })})</span> : null}
              </p>
              <p className="text-base text-ink-muted">
                {new Date(`${u.occurrence_date}T00:00:00`).toLocaleDateString(dateLocale(i18n.language), { day: "numeric", month: "long", year: "numeric" })} ·{" "}
                {daysAway(t, daysUntil(u.occurrence_date))}
                {u.person_id && (
                  <>
                    {" · "}
                    <Link className="text-kumkum-800 underline" to={`/t/${treeId}/people/${u.person_id}?tab=events`}>
                      {u.display_name}
                    </Link>
                  </>
                )}
              </p>
            </div>
            {u.reminder_id || u.covered ? (
              <Badge tone="green" icon={<Bell className="size-3" aria-hidden />}>
                {t(u.reminder_id ? "reminders.on" : "digest.all.covered")}
              </Badge>
            ) : (
              <Button
                className={TAP}
                variant="secondary"
                icon={<Bell className="size-3.5" aria-hidden />}
                loading={create.isPending && create.variables?.event_id === u.event_id}
                onClick={() => create.mutate({ event_id: u.event_id }, { onSuccess: () => onStatus(t("reminders.created", { label: familyDateLabel(u, t) })) })}
                aria-label={t("reminders.addFor", { event: familyDateLabel(u, t) })}
              >
                {t("reminders.remindMe")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MyReminders({ onStatus }: { onStatus: StatusFn }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const reminders = useReminders(treeId);
  const update = useUpdateReminder(treeId);
  const del = useDeleteReminder(treeId);
  const test = useTestReminder(treeId);
  const all = useAllReminders(treeId);
  // "No reminders yet" would contradict the switch above when it is on
  if (reminders.data?.length === 0 && all.data?.on) return null;
  return (
    <section aria-labelledby="my-title" className="space-y-3">
      <h2 id="my-title" className="font-display text-xl font-semibold">
        {t("reminders.mine")}
      </h2>
      {reminders.isLoading && <Spinner />}
      <ErrorAlert error={reminders.error || update.error || del.error || test.error} />
      {reminders.data && reminders.data.length === 0 && <EmptyState title={t("reminders.noneMine")}>{t("reminders.noneMineHint")}</EmptyState>}
      <ul className="grid gap-3 md:grid-cols-2">
        {reminders.data?.map((r) => (
          <li key={r.id} className="card space-y-2 p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{familyDateLabel(r, t) ?? t("reminders.unavailableEvent")}</p>
                {r.person_id && (
                  <Link className="text-base text-kumkum-800 underline" to={`/t/${treeId}/people/${r.person_id}?tab=events`}>
                    {r.person_name}
                  </Link>
                )}
              </div>
              <Badge tone={r.active && r.deliverable ? "green" : "stone"}>{r.active ? (r.deliverable ? t("reminders.active") : t("reminders.notDeliverable")) : t("reminders.paused")}</Badge>
            </div>
            <p className="text-base text-ink-muted">
              {t(`enum.reminderKind.${r.kind}`)} · {r.recurrence === "annual" ? t("reminders.everyYear") : t("reminders.once")} ·{" "}
              {(r.lead_days ?? []).map((d) => t("reminders.leadShort", { count: d })).join(", ")} · {(r.channels ?? []).map((c) => t(`enum.channel.${c}`)).join(", ")}
            </p>
            {r.next_occurrence && <p className="text-base">{t("reminders.next", { date: new Date(`${r.next_occurrence}T00:00:00`).toLocaleDateString(dateLocale(i18n.language), { day: "numeric", month: "long", year: "numeric" }) })}</p>}
            {r.note && <p className="text-base italic">{r.note}</p>}
            <div className="flex flex-wrap gap-2">
              <Button
                className={TAP}
                variant="secondary"
                icon={r.active ? <BellOff className="size-3.5" aria-hidden /> : <Bell className="size-3.5" aria-hidden />}
                onClick={() => update.mutate({ id: r.id, body: { active: !r.active } })}
              >
                {r.active ? t("reminders.pause") : t("reminders.resume")}
              </Button>
              <Button className={TAP} variant="secondary" icon={<Send className="size-3.5" aria-hidden />} loading={test.isPending && test.variables === r.id} onClick={() => test.mutate(r.id, { onSuccess: () => onStatus(t("reminders.testSent")) })}>
                {t("reminders.sendTest")}
              </Button>
              <Button className={TAP} variant="ghost" icon={<Trash2 className="size-3.5" aria-hidden />} onClick={() => del.mutate(r.id, { onSuccess: () => onStatus(t("reminders.deleted")) })}>
                {t("reminders.stop")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PreferencesSection({ onStatus }: { onStatus: StatusFn }) {
  const { treeId } = useTreeCtx();
  const prefs = usePreferences(treeId);
  if (prefs.isLoading) return <Spinner />;
  if (prefs.error || !prefs.data) return <ErrorAlert error={prefs.error} />;
  return <PreferencesForm key={JSON.stringify(prefs.data)} initial={prefs.data} onStatus={onStatus} />;
}

function PreferencesForm({ initial, onStatus }: { initial: PreferenceOut; onStatus: StatusFn }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const channels = useChannels();
  const save = useSavePreferences(treeId);
  const [paused, setPaused] = useState(!!initial.exists && !initial.enabled);
  const [picked, setChosen] = useState<NotificationChannel[]>(initial.channels);
  // only channels that work here are shown or saved (ADR-0046 §4)
  const offered = CHANNELS.filter((c) => (channels.data ? channels.data[c] : c === "email"));
  const reachable = useReachable();
  const chosen: NotificationChannel[] = offered.length > 1 ? picked.filter((c) => offered.includes(c) && reachable(c)) : ["email"];
  // nothing saved yet: this device knows the time zone better than the server
  const [tz, setTz] = useState(initial.exists ? initial.timezone : (deviceTimezone() ?? initial.timezone));
  const [hour, setHour] = useState(initial.send_hour);
  const [lead, setLead] = useState<number[]>(initial.default_lead_days);
  const zones = TIMEZONES.includes(tz) ? TIMEZONES : [tz, ...TIMEZONES];
  return (
    <section aria-labelledby="pref-title" className="space-y-3">
      <h3 id="pref-title" className="font-display text-lg font-semibold">
        {t("reminders.preferences")}
      </h3>
      {offered.length > 1 ? (
        <Fieldset legend={t("reminders.channels")}>
          <ChannelChoice treeId={treeId} offered={offered} chosen={chosen} onChange={setChosen} />
        </Fieldset>
      ) : (
        <p>{t("reminders.byEmail")}</p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t("reminders.timezone")}>
          {(p) => (
            <Select {...p} className={TAP} value={tz} onChange={(e) => setTz(e.target.value)}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("reminders.sendHour")}>
          {(p) => (
            <Select {...p} className={TAP} value={hour} onChange={(e) => setHour(Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {`${String(h).padStart(2, "0")}:00`}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Fieldset legend={t("reminders.defaultLead")}>
        <div className="flex flex-wrap gap-4">
          {LEAD_PRESETS.map((d) => (
            <Checkbox key={d} label={t(`reminders.lead.${d}`)} checked={lead.includes(d)} onChange={(v) => setLead(v ? [...lead, d] : lead.filter((x) => x !== d))} />
          ))}
        </div>
      </Fieldset>
      <Checkbox label={t("reminders.pauseAll")} hint={t("reminders.pauseAllHint")} checked={paused} onChange={setPaused} />
      <ErrorAlert error={save.error} />
      <Button
        className={TAP}
        loading={save.isPending}
        disabled={!chosen.length || !lead.length}
        onClick={() => save.mutate({ enabled: !paused, channels: chosen, timezone: tz, send_hour: hour, default_lead_days: lead }, { onSuccess: () => onStatus(t("reminders.prefsSaved")) })}
      >
        {t("common.save")}
      </Button>
    </section>
  );
}

function ContactsSection({ onStatus, wanted }: { onStatus: StatusFn; wanted?: NotificationChannel }) {
  const { t } = useTranslation();
  const channels = useChannels();
  const contacts = useContacts();
  const add = useAddContact();
  const verify = useVerifyContact();
  const del = useDeleteContact();
  const phoneChannels = (["sms", "whatsapp"] as NotificationChannel[]).filter((c) => channels.data?.[c]);
  const [picked, setChannel] = useState<NotificationChannel | null>(wanted ?? null);
  const channel = picked ?? phoneChannels[0] ?? "sms";
  const [number, setNumber] = useState("");
  const [codes, setCodes] = useState<Record<string, string>>({});
  if (!phoneChannels.length) return null; // no text messages on this server: nothing to say about them
  return (
    <section aria-labelledby="ct-title" id="my-number" className="space-y-3">
      <h3 id="ct-title" className="font-display text-lg font-semibold">
        {t("reminders.phones")}
      </h3>
      <p className="text-base text-ink-muted">{t("reminders.phonesHint")}</p>
      <ul className="space-y-2">
        {contacts.data?.map((c) => (
          <li key={c.id} className="flex flex-wrap items-end gap-2">
            <span className="inline-flex items-center gap-1">
              <Phone className="size-4" aria-hidden /> {t(`enum.channel.${c.channel}`)}: {c.address_hint}
            </span>
            {c.verified ? (
              <Badge tone="green">{t("reminders.verified")}</Badge>
            ) : (
              <>
                <Field label={t("reminders.code")}>
                  {(p) => <TextInput {...p} inputMode="numeric" maxLength={6} value={codes[c.id] ?? ""} onChange={(e) => setCodes({ ...codes, [c.id]: e.target.value })} />}
                </Field>
                <Button className={TAP} loading={verify.isPending} onClick={() => verify.mutate({ id: c.id, code: (codes[c.id] ?? "").trim() }, { onSuccess: () => onStatus(t("reminders.verifiedStatus")) })}>
                  {t("reminders.verify")}
                </Button>
              </>
            )}
            <Button className={TAP} variant="ghost" icon={<Trash2 className="size-3.5" aria-hidden />} onClick={() => del.mutate(c.id)}>
              {t("common.remove")}
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-end gap-2">
        <Field label={t("reminders.channel")}>
          {(p) => (
            <Select {...p} className={TAP} value={channel} onChange={(e) => setChannel(e.target.value as NotificationChannel)}>
              {phoneChannels.map((c) => (
                <option key={c} value={c}>
                  {t(`enum.channel.${c}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("reminders.phone")} hint="+919876543210">
          {(p) => <TextInput {...p} className="scroll-mt-40" type="tel" autoComplete="tel" value={number} onChange={(e) => setNumber(e.target.value)} />}
        </Field>
        <Button loading={add.isPending} disabled={!number.trim()} onClick={() => add.mutate({ channel, address: number.trim() }, { onSuccess: () => { setNumber(""); onStatus(t("reminders.codeSent")); } })}>
          {t("reminders.sendCode")}
        </Button>
      </div>
      <ErrorAlert error={add.error || verify.error || del.error} />
    </section>
  );
}

function HistorySection() {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const history = useDeliveryHistory(treeId);
  const rows = history.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section aria-labelledby="hist-title" className="space-y-3">
      <h3 id="hist-title" className="font-display text-lg font-semibold">
        {t("reminders.history")}
      </h3>
      {history.isLoading && <Spinner />}
      <ErrorAlert error={history.error} />
      {history.data && rows.length === 0 && <p className="text-base text-ink-muted">{t("reminders.noHistory")}</p>}
      {rows.length > 0 && (
        <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
          {rows.map((d) => (
            <li key={d.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="font-semibold">
                  {familyDateLabel(d, t) ?? t(d.source === "digest" ? "digest.letter.title" : d.source === "invitation" ? "digest.invitationNote" : "reminders.unavailableEvent")}
                  {d.is_test && <span className="ml-1 font-normal text-ink-muted">({t("reminders.test")})</span>}
                </p>
                <p className="text-base text-ink-muted">
                  {new Date(d.scheduled_for).toLocaleString(dateLocale(i18n.language), { dateStyle: "medium", timeStyle: "short" })} · {t(`enum.channel.${d.channel}`)}
                  {d.attempts > 1 ? ` · ${t("reminders.attempts", { count: d.attempts })}` : ""}
                </p>
                {d.cancelled_reason && (
                  <p className="text-base text-ink-muted">{t(`reminders.cancelReason.${d.cancelled_reason}`, { defaultValue: t("reminders.cancelReason.other") })}</p>
                )}
              </div>
              <Badge tone={d.status === "sent" ? "green" : d.status === "failed" ? "red" : "stone"}>{t(`enum.deliveryStatus.${d.status}`)}</Badge>
            </li>
          ))}
        </ul>
      )}
      {history.hasNextPage && (
        <Button variant="secondary" className={TAP} onClick={() => void history.fetchNextPage()}>
          {t("common.loadMore")}
        </Button>
      )}
    </section>
  );
}
