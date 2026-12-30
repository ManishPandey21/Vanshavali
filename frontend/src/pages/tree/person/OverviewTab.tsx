import { Perm } from "../../../lib/permissions";
import { PlacesSummary } from "./PlacesSummary";
import { ChallengeButton, ReviewBadge } from "../../../components/review/ReviewParts";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Edit3, Plus, Star, Trash2 } from "lucide-react";
import type { NameOut, PersonOut, ProfileStatus, SexAtBirth, VitalSummary } from "../../../api/types";
import { useAddName, useDeleteName, useFamily, usePersonEvents, useUpdateName, useUpdatePerson } from "../../../api/hooks/people";
import { EventDialog } from "./EventDialog";
import { useTreeCtx } from "../../../lib/tree-context";
import { PersonTraditions } from "../TraditionsPage";
import { lifeStory } from "../../../lib/story";
import { nameText } from "../../../lib/names";
import { DateText, TimeText } from "../../../components/dates/DateText";
import { EvidenceBadge, RedactionNotice } from "../../../components/person/badges";
import { NameFields, cleanName, nameHasContent, type NameDraft } from "../../../components/person/NameFields";
import { SEXES, STATUSES } from "../../../components/person/PersonForm";
import { MotherTongueSelect, motherTongueBody, motherTongueError, motherTongueFrom } from "../../../components/person/MotherTongueSelect";
import { Button } from "../../../components/ui/Button";
import { ConfirmDialog, Dialog } from "../../../components/ui/Dialog";
import { ErrorAlert } from "../../../components/ui/feedback";
import { Field, Select, TextArea, TextInput } from "../../../components/ui/form";
import { Badge } from "../../../components/ui/Badge";

/** One fact: what it is, what is recorded, and for editors a pencil right beside it (audit item 39). */
function Row({ label, children, onEdit, editLabel }: { label: string; children: React.ReactNode; onEdit?: () => void; editLabel?: string }) {
  return (
    <div className="grid grid-cols-1 py-1.5 sm:grid-cols-[9rem_1fr] sm:items-center sm:gap-3">
      <dt className="text-sm font-semibold text-ink-muted">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2 text-base">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">{children}</div>
        {onEdit && <PencilButton label={editLabel ?? label} onClick={onEdit} />}
      </dd>
    </div>
  );
}

export function PencilButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="grid size-11 shrink-0 place-items-center rounded-lg text-kumkum-800 hover:bg-kumkum-50">
      <Edit3 className="size-5" aria-hidden />
    </button>
  );
}

export function VitalRows({
  vital,
  kind,
  redacted,
  onEdit,
  onBirthField,
}: {
  vital: VitalSummary | null | undefined;
  kind: "birth" | "death";
  redacted: string[];
  /** Present only for editors: opens the event editor for this vital. */
  onEdit?: () => void;
  onBirthField?: (field: "date" | "time" | "place") => void;
}) {
  const { t } = useTranslation();
  const r = new Set([...(vital?.redacted_fields ?? []), ...(kind === "birth" ? redacted : [])]);
  const place = vital?.place_as_recorded || vital?.place_name;
  const recorded = !!vital?.event_id;
  const birthLabel = (field: "time" | "place") => t(recorded ? `person.birthEdit.${field}` : `ppl.birthAdd.${field}`);
  const none = <span className="text-ink-muted">{t("person.notRecorded")}</span>;
  return (
    <>
      <Row
        label={t(`person.${kind}Date`)}
        onEdit={kind === "birth" && r.has("birth_date_full") ? undefined : onEdit}
        editLabel={t(recorded ? (kind === "birth" ? "person.birthEdit.date" : `person.vitalEdit.${kind}`) : `person.vitalAdd.${kind}`)}
      >
        {vital?.date ? <DateText date={vital.date} /> : none}
        {kind === "birth" && r.has("birth_date_full") && (
          <div>
            <RedactionNotice label={t("privacy.fullDateHidden")} />
          </div>
        )}
      </Row>
      {kind === "birth" && (
        <Row label={t("person.birthTime")} onEdit={onBirthField && !r.has("birth_time") ? () => onBirthField("time") : undefined} editLabel={birthLabel("time")}>
          {r.has("birth_time") ? <RedactionNotice /> : vital?.time && (vital.time as { value?: string }).value ? <TimeText time={vital.time} /> : none}
        </Row>
      )}
      <Row
        label={t(`person.${kind}Place`)}
        onEdit={kind === "death" ? onEdit : onBirthField && !r.has("birth_place_detail") ? () => onBirthField("place") : undefined}
        editLabel={kind === "death" ? t("ppl.deathPlace") : birthLabel("place")}
      >
        {kind === "birth" && r.has("birth_place_detail") ? (
          <RedactionNotice />
        ) : place ? (
          <span>
            {place}
            {vital?.place_name && vital.place_as_recorded && vital.place_name !== vital.place_as_recorded && (
              <span className="ml-1 text-sm text-ink-muted">({t("person.linkedPlace", { place: vital.place_name })})</span>
            )}
          </span>
        ) : (
          none
        )}
      </Row>
    </>
  );
}

type DetailField = "sex_at_birth" | "gender_identity" | "occupation" | "mother_tongue" | "contact_info" | "residential_address" | "notes";

/** The Story section: the person's life, then each recorded fact with a pencil beside it for editors. */
export function OverviewTab({ person }: { person: PersonOut }) {
  const { t } = useTranslation();
  const { can } = useTreeCtx();
  const redacted = person.redacted_fields ?? [];
  const canEdit = !!person.can_edit;
  const [editing, setEditing] = useState<DetailField | "all" | null>(null);
  const [vitalAction, setVitalAction] = useState<"birth" | "death" | null>(null);
  const [birthField, setBirthField] = useState<BirthField>("date");
  const editBirth = (field: BirthField) => {
    setBirthField(field);
    setVitalAction("birth");
  };
  const none = <span className="text-ink-muted">{t("person.notRecorded")}</span>;
  /** A detail kept on the person itself; hidden groups are named but never editable here. */
  const detail = (field: DetailField, label: string, value: string | null | undefined, group: string | null, always: boolean) => {
    const hidden = !!group && redacted.includes(group);
    if (!value && !hidden && !(always && canEdit)) return null;
    return (
      <Row label={label} onEdit={canEdit && !hidden ? () => setEditing(field) : undefined} editLabel={t("ppl.editField", { field: label })}>
        {hidden ? <RedactionNotice /> : value ? <span className="whitespace-pre-wrap">{value}</span> : none}
      </Row>
    );
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <LifeStory person={person} />
      <section className="card p-4" aria-labelledby="ov-vitals">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ov-vitals" className="font-display text-lg font-semibold">
            {t("person.vitals")}
          </h2>
          {canEdit && (
            <Button size="sm" variant="ghost" onClick={() => setEditing("all")}>
              {t("person.editDetails")}
            </Button>
          )}
        </div>
        <dl className="divide-y divide-stone-100">
          <VitalRows vital={person.birth} kind="birth" redacted={redacted} onEdit={canEdit ? () => editBirth("date") : undefined} onBirthField={canEdit ? editBirth : undefined} />
          {(person.profile_status === "deceased" || person.death) && (
            <VitalRows vital={person.death} kind="death" redacted={redacted} onEdit={canEdit ? () => setVitalAction("death") : undefined} />
          )}
          {detail("sex_at_birth", t("person.sexAtBirth"), person.sex_at_birth ? t(`enum.sex.${person.sex_at_birth}`) : null, null, true)}
          {detail("gender_identity", t("person.genderIdentity"), person.gender_identity, "gender_identity", false)}
          {detail("occupation", t("person.occupation"), person.occupation, "occupation", true)}
          {detail("mother_tongue", t("motherTongue.label"), person.mother_tongue, "heritage", true)}
          {detail("contact_info", t("person.contact"), person.contact_info, "contact", false)}
          {detail("residential_address", t("person.address"), person.residential_address, "address", false)}
          {detail("notes", t("person.notes"), person.notes, "notes", false)}
        </dl>
      </section>
      <NamesSection person={person} />
      <PlacesSummary person={person} canWrite={canEdit && can(Perm.ASSERTION_WRITE)} />
      <SurnameTimeline person={person} />
      <div className="lg:col-span-2">
        <PersonTraditions personId={person.id} />
      </div>
      {vitalAction && <VitalEventDialog person={person} kind={vitalAction} birthField={vitalAction === "birth" ? birthField : undefined} onClose={() => setVitalAction(null)} />}
      {editing && <EditDetailsDialog person={person} focus={editing === "all" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

type BirthField = "date" | "time" | "place";

/** Opens the canonical event editor for a birth/death; the person's events are fetched only once an action is used. */
export function VitalEventDialog({ person, kind, birthField, onClose }: { person: PersonOut; kind: "birth" | "death"; birthField?: BirthField; onClose: () => void }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  // Keep the selected claim stable while a successful create refreshes the profile. Switching
  // from a new event to the returned id here would unmount its mutation before onClose runs.
  const [eventId] = useState(() => (kind === "birth" ? person.birth : person.death)?.event_id);
  const events = usePersonEvents(treeId, person.id, !!eventId);
  // a first birth uses the same short form as a correction (audit item 41)
  if (!eventId) return <EventDialog personId={person.id} personName={person.display_name} event={null} initialType={kind} birthField={birthField} onClose={onClose} />;
  const event = events.data?.find((e) => e.id === eventId);
  if (!event) {
    return (
      <Dialog
        open
        onClose={onClose}
        title={t(`person.vitalEdit.${kind}`)}
        footer={
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        }
      >
        {events.isFetching ? <p role="status">{t("common.loading")}</p> : <p role="alert">{t("person.birthEdit.unavailable")}</p>}
        <ErrorAlert error={events.error} />
        {!events.isFetching && <Button variant="secondary" onClick={() => void events.refetch()}>{t("person.birthEdit.reload")}</Button>}
      </Dialog>
    );
  }
  return <EventDialog personId={person.id} personName={person.display_name} event={event} birthField={birthField} onClose={onClose} />;
}

const rangeYear = (r: unknown, key: "from" | "to"): number | null => {
  const d = r && typeof r === "object" ? (r as Record<string, unknown>)[key] : null;
  const y = d && typeof d === "object" ? (d as { year?: number | null }).year : null;
  return typeof y === "number" ? y : null;
};

function LifeStory({ person }: { person: PersonOut }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const family = useFamily(treeId, person.id, []);
  const lines = lifeStory(person, family.data, t, i18n.language);
  if (!lines.length) return null;
  return (
    <section className="card bg-gradient-to-br from-white to-haldi-100/50 p-5 lg:col-span-2" aria-labelledby="ov-story">
      <h2 id="ov-story" className="font-display text-xl font-semibold">
        {t("lifeStory.title")}
      </h2>
      <p className="mt-2 max-w-prose text-lg leading-relaxed">{lines.join(" ")}</p>
      <p className="mt-2 text-sm text-ink-muted">{t("lifeStory.note")}</p>
    </section>
  );
}

/**
 * Former surnames over time ("Sharma until 1950, then Upadhyay"), from historical names with the
 * years they were used (ADR-0026 §2). Nothing is inferred: only recorded names and years.
 */
function SurnameTimeline({ person }: { person: PersonOut }) {
  const { t } = useTranslation();
  const former = (person.names ?? [])
    .filter((n) => n.type === "historical" && (n.surname || n.full_name_as_recorded))
    .sort((a, b) => (rangeYear(a.date_range, "from") ?? rangeYear(a.date_range, "to") ?? 0) - (rangeYear(b.date_range, "from") ?? rangeYear(b.date_range, "to") ?? 0));
  if (!former.length) return null;
  const current = (person.names ?? []).find((n) => n.is_preferred);
  return (
    <section className="card p-4" aria-labelledby="ov-surnames">
      <h2 id="ov-surnames" className="font-display text-lg font-semibold">
        {t("names.surnameTimeline")}
      </h2>
      <ol className="mt-2 space-y-2 border-l-2 border-haldi-300 pl-4">
        {former.map((n) => {
          const from = rangeYear(n.date_range, "from");
          const to = rangeYear(n.date_range, "to");
          return (
            <li key={n.id} className="text-sm">
              <span className="font-medium" lang={n.language ?? undefined}>
                {n.surname || n.full_name_as_recorded}
              </span>{" "}
              <span className="text-ink-muted">
                {from && to ? t("names.yearsFromTo", { from, to }) : to ? t("names.yearsUntil", { to }) : from ? t("names.yearsFrom", { from }) : t("names.yearsUnknown")}
              </span>
            </li>
          );
        })}
        {current?.surname && (
          <li className="text-sm">
            <span className="font-medium" lang={current.language ?? undefined}>
              {current.surname}
            </span>{" "}
            <span className="text-ink-muted">{t("names.now")}</span>
          </li>
        )}
      </ol>
    </section>
  );
}

function NamesSection({ person }: { person: PersonOut }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const [editing, setEditing] = useState<NameOut | "new" | null>(null);
  const [deleting, setDeleting] = useState<NameOut | null>(null);
  const del = useDeleteName(treeId, person.id);
  const names = person.names ?? [];
  return (
    <section className="card p-4" aria-labelledby="ov-names">
      <div className="flex items-center justify-between">
        <h2 id="ov-names" className="font-display text-lg font-semibold">
          {t("names.title")}
        </h2>
        {person.can_edit && (
          <Button size="sm" variant="ghost" icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing("new")}>
            {t("names.add")}
          </Button>
        )}
      </div>
      <ul className="mt-2 divide-y divide-stone-100">
        {names.map((n) => (
          <li key={n.id} className="flex items-start justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="text-base font-medium [overflow-wrap:anywhere]" lang={n.language ?? undefined} dir={n.script === "Arab" ? "rtl" : undefined}>
                {nameText(n)}
                {n.is_preferred && <Star className="ml-1 inline size-3.5 fill-haldi-500 text-haldi-500" aria-label={t("names.preferred")} />}
              </p>
              {n.romanized_value && <p className="text-xs text-ink-muted">{n.romanized_value}</p>}
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <Badge tone="stone">{t(`enum.nameType.${n.type}`)}</Badge>
                {n.language && (
                  <Badge tone="stone">
                    {n.language}
                    {n.script ? ` · ${n.script}` : ""}
                  </Badge>
                )}
                <EvidenceBadge status={n.evidence_status} />
                <ReviewBadge state={n.review_state} />
              </div>
              {n.full_name_as_recorded && n.full_name_as_recorded !== nameText(n) && (
                <p className="mt-1 text-xs text-ink-muted" lang={n.language ?? undefined}>
                  {t("names.asRecorded")}: “{n.full_name_as_recorded}”
                </p>
              )}
            </div>
            <div className="flex shrink-0 gap-1">
              <ChallengeButton treeId={treeId} targetType="name" targetId={n.id} label={nameText(n)} />
            </div>
            {person.can_edit && (
              <div className="flex shrink-0 gap-1">
                <button type="button" className="grid size-11 place-items-center rounded-lg hover:bg-parchment-deep" onClick={() => setEditing(n)} aria-label={t("names.editName", { name: nameText(n) })}>
                  <Edit3 className="size-4" aria-hidden />
                </button>
                {names.length > 1 && (
                  <button type="button" className="grid size-11 place-items-center rounded-lg text-red-800 hover:bg-red-50" onClick={() => setDeleting(n)} aria-label={t("names.deleteName", { name: nameText(n) })}>
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {editing && <NameDialog personId={person.id} name={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t("names.deleteTitle")}
        body={deleting ? t("names.deleteBody", { name: nameText(deleting) }) : ""}
        confirmLabel={t("common.delete")}
        danger
        loading={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      >
        <ErrorAlert error={del.error} />
      </ConfirmDialog>
    </section>
  );
}

function toDraft(n: NameOut): NameDraft {
  return {
    type: n.type,
    given_name: n.given_name ?? "",
    middle_names: n.middle_names ?? "",
    patronymic: n.patronymic ?? "",
    matronymic: n.matronymic ?? "",
    surname: n.surname ?? "",
    family_house_name: n.family_house_name ?? "",
    village_prefix: n.village_prefix ?? "",
    honorific_prefix: n.honorific_prefix ?? "",
    honorific_suffix: n.honorific_suffix ?? "",
    full_name_as_recorded: n.full_name_as_recorded ?? "",
    language: n.language,
    script: n.script,
    romanized_value: n.romanized_value ?? "",
    date_range: (n.date_range as NameDraft["date_range"]) ?? null,
    is_preferred: n.is_preferred,
    evidence_status: n.evidence_status,
    confidence: n.confidence,
  };
}

export function NameDialog({ personId, name, onClose }: { personId: string; name: NameOut | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const add = useAddName(treeId, personId);
  const update = useUpdateName(treeId, personId);
  const [draft, setDraft] = useState<NameDraft>(() =>
    name ? toDraft(name) : { type: "transliteration", language: "hi", script: "Deva", given_name: "", surname: "", is_preferred: false, evidence_status: "USER_ASSERTION" },
  );
  const [err, setErr] = useState<string | null>(null);
  // names accepted from a transliteration suggestion (ADR-0025), saved with this one
  const [extra, setExtra] = useState<NameDraft[]>([]);
  const mutation = name ? update : add;
  const saveExtra = async () => {
    for (const n of extra) await add.mutateAsync(cleanName(n));
    onClose();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!nameHasContent(draft)) {
      setErr(t("person.err.nameRequired"));
      return;
    }
    setErr(null);
    if (name) {
      // PATCH: send every editable part so cleared fields become null.
      const body: Record<string, unknown> = { expected_revision: name.revision };
      for (const [k, v] of Object.entries(draft)) body[k] = typeof v === "string" ? v.trim() || null : v;
      update.mutate({ id: name.id, body }, { onSuccess: () => void saveExtra() });
    } else add.mutate(cleanName(draft), { onSuccess: () => void saveExtra() });
  };
  return (
    <Dialog
      protectChanges
      open
      onClose={onClose}
      title={name ? t("names.editTitle") : t("names.addTitle")}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="name-form" loading={mutation.isPending}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <form id="name-form" onSubmit={submit} noValidate className="space-y-3">
        <NameFields index={0} value={draft} onChange={setDraft} error={err} onAddName={(n) => setExtra((xs) => [...xs, n])} />
        {extra.length > 0 && (
          <p className="text-xs text-ink-muted">
            {t("translit.addedNote")}{" "}
            {extra.map((n) => (
              <span key={`${n.given_name}|${n.surname}`} lang={n.language ?? undefined} className="mr-2 font-medium text-ink">
                {[n.given_name, n.surname].filter(Boolean).join(" ")}
              </span>
            ))}
          </p>
        )}
        <ErrorAlert error={mutation.error} />
      </form>
    </Dialog>
  );
}

export function EditDetailsDialog({ person, focus, onClose }: { person: PersonOut; /** the row whose pencil was tapped */ focus?: DetailField; onClose: () => void }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const update = useUpdatePerson(treeId, person.id);
  const redacted = person.redacted_fields ?? [];
  const [d, setD] = useState({
    profile_status: person.profile_status,
    sex_at_birth: (person.sex_at_birth ?? "") as SexAtBirth | "",
    occupation: person.occupation ?? "",
    gender_identity: person.gender_identity ?? "",
    contact_info: person.contact_info ?? "",
    residential_address: person.residential_address ?? "",
    notes: person.notes ?? "",
  });
  const [motherTongue, setMotherTongue] = useState(() => motherTongueFrom(person.mother_tongue, person.mother_tongue_code));
  const [submitted, setSubmitted] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!redacted.includes("heritage") && motherTongueError(motherTongue)) return;
    const body: Record<string, unknown> = {
      expected_revision: person.revision,
      profile_status: d.profile_status,
    };
    if (d.sex_at_birth) body.sex_at_birth = d.sex_at_birth;
    // Never overwrite a field the viewer can't see (it arrived redacted as null).
    if (!redacted.includes("occupation")) body.occupation = d.occupation.trim() || null;
    if (!redacted.includes("gender_identity")) body.gender_identity = d.gender_identity.trim() || null;
    if (!redacted.includes("contact")) body.contact_info = d.contact_info.trim() || null;
    if (!redacted.includes("address")) body.residential_address = d.residential_address.trim() || null;
    if (!redacted.includes("notes")) body.notes = d.notes.trim() || null;
    if (!redacted.includes("heritage")) {
      const mt = motherTongueBody(motherTongue);
      // send only a change, so an unchanged list entry is not re-checked or relinked
      if (mt.mother_tongue !== (person.mother_tongue ?? null) || mt.mother_tongue_code !== (person.mother_tongue_code ?? null)) Object.assign(body, mt);
    }
    update.mutate(body, { onSuccess: onClose });
  };
  return (
    <Dialog
      protectChanges
      open
      onClose={onClose}
      title={t("person.editDetails")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="details-form" loading={update.isPending}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <form id="details-form" onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2" noValidate>
        <Field label={t("person.status")}>
          {(p) => (
            <Select {...p} value={d.profile_status} onChange={(e) => setD({ ...d, profile_status: e.target.value as ProfileStatus })}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`enum.profileStatus.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("person.sexAtBirth")}>
          {(p) => (
            <Select {...p} data-autofocus={focus === "sex_at_birth" || undefined} value={d.sex_at_birth} onChange={(e) => setD({ ...d, sex_at_birth: e.target.value as SexAtBirth | "" })}>
              <option value="">{t("person.notRecorded")}</option>
              {SEXES.map((s) => (
                <option key={s} value={s}>
                  {t(`enum.sex.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {!redacted.includes("occupation") && (
          <Field label={t("person.occupation")}>{(p) => <TextInput {...p} data-autofocus={focus === "occupation" || undefined} value={d.occupation} onChange={(e) => setD({ ...d, occupation: e.target.value })} />}</Field>
        )}
        {!redacted.includes("gender_identity") && (
          <Field label={t("person.genderIdentity")} hint={t("person.genderIdentityHint")}>
            {(p) => <TextInput {...p} data-autofocus={focus === "gender_identity" || undefined} value={d.gender_identity} onChange={(e) => setD({ ...d, gender_identity: e.target.value })} />}
          </Field>
        )}
        {!redacted.includes("heritage") && (
          <div className="sm:col-span-2">
            <MotherTongueSelect autoFocus={focus === "mother_tongue"} value={motherTongue} onChange={setMotherTongue} showErrors={submitted} />
          </div>
        )}
        <p className="text-xs text-ink-muted sm:col-span-2">{t("person.contactsOnTab")}</p>
        {!redacted.includes("contact") && (
          <Field label={t("person.contact")} className="sm:col-span-2">
            {(p) => <TextArea {...p} data-autofocus={focus === "contact_info" || undefined} rows={2} value={d.contact_info} onChange={(e) => setD({ ...d, contact_info: e.target.value })} />}
          </Field>
        )}
        {!redacted.includes("address") && (
          <Field label={t("person.address")} className="sm:col-span-2">
            {(p) => <TextArea {...p} data-autofocus={focus === "residential_address" || undefined} rows={2} value={d.residential_address} onChange={(e) => setD({ ...d, residential_address: e.target.value })} />}
          </Field>
        )}
        {!redacted.includes("notes") && (
          <Field label={t("person.notes")} className="sm:col-span-2">
            {(p) => <TextArea {...p} data-autofocus={focus === "notes" || undefined} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />}
          </Field>
        )}
        <div className="sm:col-span-2">
          <ErrorAlert error={update.error} />
        </div>
      </form>
    </Dialog>
  );
}
