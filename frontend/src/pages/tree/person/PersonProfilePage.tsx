import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CalendarDays, Cake, Camera, ChevronLeft, ChevronRight, Edit3, Flag, Flower2, Home, ListChecks, MessageCircle, MessageCircleQuestion, MessageSquareWarning, Network, Route, ScanLine, Type, UserMinus, Users } from "lucide-react";
import { useClaims } from "../../../api/hooks/trees";
import { ActionMenu, menuItem } from "../../../components/person/ActionMenu";
import { PersonAvatar } from "../../../components/person/PersonAvatar";
import { PersonRelation } from "../../../components/person/PersonIdentity";
import { PortraitDialog } from "../../../components/photos/PortraitDialog";
import { useMe } from "../../../api/hooks/auth";
import { useDeletePerson, usePerson, usePersonEvents } from "../../../api/hooks/people";
import { useRequestClaim } from "../../../api/hooks/heritage";
import type { PersonOut, QuestionKind } from "../../../api/types";
import { useTreeCtx } from "../../../lib/tree-context";
import { Perm } from "../../../lib/permissions";
import { dirOfText, langOfText, nativeScriptNames, nameText } from "../../../lib/names";
import { forgetPerson, rememberPerson } from "../../../lib/recent";
import { PersonBadges, PrivacyBadge, RedactionNotice } from "../../../components/person/badges";
import { DateText } from "../../../components/dates/DateText";
import { HeritageProfile } from "../../../components/heritage/HeritageProfile";
import { CitationList } from "../../../components/evidence/Citations";
import { Button, ButtonLink } from "../../../components/ui/Button";
import { ConfirmDialog, Dialog } from "../../../components/ui/Dialog";
import { ErrorAlert, LiveRegion, Spinner } from "../../../components/ui/feedback";
import { Field, TextArea } from "../../../components/ui/form";
import { Tabs } from "../../../components/ui/Tabs";
import { Badge } from "../../../components/ui/Badge";
import { EditDetailsDialog, NameDialog, OverviewTab, VitalEventDialog } from "./OverviewTab";
import { HistoryTab } from "./HistoryTab";
import { ChallengeDialog } from "../../../components/review/ReviewParts";
import { PendingChangesNotice } from "../../../components/review/PendingChangesNotice";
import { TimelineTab } from "./TimelineTab";
import { EventsTab } from "./EventsTab";
import { PhotosTab } from "./PhotosTab";
import { VisualizationsTab } from "./VisualizationsTab";
import { FamilyTab } from "./FamilyTab";
import { HouseholdsTab } from "./HouseholdsTab";
import { GuardianCard } from "../../../components/consent/GuardianConsent";
import { PrivacyTab } from "./PrivacyTab";
import { AskRelativeDialog } from "../../../components/questions/AskRelativeDialog";
import { QuestionInbox } from "../../../components/questions/QuestionInbox";
import { useQuestions } from "../../../api/hooks/questions";
import { VoiceMemories } from "../../../components/memories/VoiceMemories";
import { AstrologyTab } from "./AstrologyTab";
import { DocumentsTab, PropertyInterestsSection } from "./DocumentsTab";
import { ApiError } from "../../../api/client";
import { ClaimInviteDialog } from "../../../components/consent/ClaimInviteShare";
import { AddressesContactsTab } from "./AddressesContactsTab";

/** The five sections of a profile (UX audit B6). Everything else is one tap further, under "More". */
const MAIN_TABS = ["overview", "family", "photos", "events", "more"] as const;
const MORE_GROUPS = {
  life: ["timeline", "addresses", "households"],
  heritage: ["heritage", "astrology"],
  records: ["documents", "sources", "property"],
  views: ["visualizations"],
  care: ["privacy", "history"],
} as const;
const MORE_TABS: string[] = Object.values(MORE_GROUPS).flat();

/** The first question worth asking a relative: something about this person that nobody has written down. */
function unknownFact(p: PersonOut): QuestionKind {
  if (!p.birth?.date) return "birth_date";
  if (!p.birth.place_name && !p.birth.place_as_recorded) return "birth_place";
  if (p.profile_status === "deceased" && !p.death?.date) return "death_date";
  if (!p.occupation && !p.redacted_fields?.includes("occupation")) return "occupation";
  return "memory";
}

export function PersonProfilePage() {
  const { personId = "" } = useParams();
  const { t } = useTranslation();
  const { treeId, tree, can, isAdmin } = useTreeCtx();
  const me = useMe();
  const person = usePerson(treeId, personId);
  const [params, setParams] = useSearchParams();
  const wanted = params.get("tab") ?? "";
  const tab = (MAIN_TABS as readonly string[]).includes(wanted) || MORE_TABS.includes(wanted) ? wanted : "overview";
  const claims = useClaims(treeId);
  const [claimOpen, setClaimOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [editOpen, setEditOpen] = useState(params.get("edit") === "1"); // "Edit" on the person's card in the tree
  const [editPart, setEditPart] = useState<"name" | "birth" | "death" | "details" | null>(null);
  const [portraitOpen, setPortraitOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const del = useDeletePerson(treeId);
  const navigate = useNavigate();

  useEffect(() => {
    if (person.data) rememberPerson(treeId, person.data.id);
    if (person.error instanceof ApiError && person.error.status === 404) forgetPerson(treeId, personId);
  }, [person.data, person.error, treeId, personId]);

  if (person.isLoading) return <Spinner />;
  if (person.error || !person.data) return <ErrorAlert error={person.error} />;
  const p = person.data;
  const isClaimant = !!me.data && p.claimed_by_user_id === me.data.id;
  const canPrivacy = can(Perm.PRIVACY_MANAGE) || isClaimant;
  const native = nativeScriptNames(p.names);
  const canProperty = can(Perm.PROPERTY_READ) || can(Perm.PROPERTY_WRITE);
  const allowed = (id: string) => (id !== "privacy" || canPrivacy) && (id !== "property" || canProperty);
  const setTab = (id: string) => {
    const next = new URLSearchParams(params);
    next.set("tab", id);
    setParams(next, { replace: true });
  };
  // "This is me" is offered once, to someone who has no profile yet, on a living person's profile
  // nobody has claimed (UX audit B7). The server checks every claim again.
  const hasClaim = !!tree.my_linked_person_id || !claims.data || claims.data.some((c) => c.user_id === me.data?.id && c.kind !== "removal" && c.status === "requested");
  const canClaim = !!me.data && p.profile_status === "living" && !p.claimed_by_user_id && !hasClaim;
  const canInvite = !p.is_minor && !p.claimed_by_user_id && p.can_edit && p.profile_status !== "deceased";
  // someone who may add to this profile may also ask a relative about it (ADR-0044)
  const canAsk = !!p.can_edit && can(Perm.PERSON_WRITE);
  const redacted = p.redacted_fields ?? [];

  return (
    <article aria-labelledby="person-name">
      <header className="mb-5 rounded-2xl border border-stone-200 bg-gradient-to-br from-white to-kumkum-50 p-4 sm:p-6">
        {/* on a phone a name with a very long word goes under the photo, so it is not cut in the middle */}
        <div className="flex flex-wrap items-start gap-x-4 gap-y-3 sm:gap-x-6">
          <div className="flex shrink-0 flex-col items-center gap-1">
            <PersonAvatar name={p.display_name} sex={p.sex_at_birth} photoId={p.portrait_document_id} size="xl" />
            {p.can_edit && (
              <button type="button" className="min-h-11 px-1 text-base font-medium text-kumkum-800 underline" onClick={() => setPortraitOpen(true)}>
                {p.portrait_document_id ? t("portrait.change") : t("portrait.add")}
              </button>
            )}
          </div>
          <div className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${p.display_name.split(/\s+/).some((w) => w.length > 13) ? "basis-full sm:basis-0" : "basis-0"}`}>
            <h1 id="person-name" lang={langOfText(p.display_name)} dir={dirOfText(p.display_name)} className="max-w-full font-display text-2xl font-bold sm:text-3xl">
              {p.display_name}
            </h1>
            {native.length > 0 && (
              <p className="mt-1 flex flex-wrap gap-x-3 text-lg text-ink">
                {native.map((n) => (
                  <span key={n.id} className="max-w-full" lang={n.language ?? undefined} dir={n.script === "Arab" ? "rtl" : undefined}>
                    {nameText(n)}
                  </span>
                ))}
              </p>
            )}
            <p className="mt-1 text-base">
              <PersonRelation personId={p.id} />
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <PersonBadges person={p} />
              {p.privacy_level && p.privacy_level !== tree.default_person_privacy && <PrivacyBadge level={p.privacy_level} />}
              {p.claimed_by_user_id && <Badge tone="green">{isClaimant ? t("claim.yours") : t("claim.claimed")}</Badge>}
            </div>
            <p className="mt-2 text-base text-ink-muted">
              {p.birth?.date ? (
                <>
                  {t("person.born")} <DateText date={p.birth.date} showOriginal={false} />
                </>
              ) : null}
              {p.death?.date ? (
                <>
                  {" · "}
                  {t("person.died")} <DateText date={p.death.date} showOriginal={false} />
                </>
              ) : null}
            </p>
            {redacted.length > 0 && (
              <p className="mt-1">
                <RedactionNotice label={t("privacy.someHidden", { count: redacted.length })} />
              </p>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {p.can_edit && (
            <Button className="max-[26rem]:[&_svg]:hidden" icon={<Edit3 className="size-5" aria-hidden />} onClick={() => setEditOpen(true)}>
              {t("common.edit")}
            </Button>
          )}
          <ButtonLink to={`/t/${treeId}/tree/${p.id}`} variant="secondary" className="max-[26rem]:[&_svg]:hidden" icon={<Network className="size-5" aria-hidden />}>
            {t("person.viewInTree")}
          </ButtonLink>
          <ActionMenu label={t("everyday.actions")}>
            {(close) => (
              <>
                <Link to={`/t/${treeId}/relationship?${tree.my_linked_person_id && tree.my_linked_person_id !== p.id ? "to" : "from"}=${p.id}`} className={menuItem}>
                  <Route className="size-5 shrink-0" aria-hidden /> {t("person.howRelated")}
                </Link>
                {p.can_edit && (
                  <button type="button" className={menuItem} onClick={() => (close(), setCorrecting(true))}>
                    <MessageSquareWarning className="size-5 shrink-0" aria-hidden /> {t("review.challengeTitle")}
                  </button>
                )}
                {canAsk && (
                  <button type="button" className={menuItem} onClick={() => (close(), setAsking(true))}>
                    <MessageCircleQuestion className="size-5 shrink-0" aria-hidden /> {t("profile.askRelative")}
                  </button>
                )}
                {/* Hint only: the server re-checks write access, living status and age (ADR-0011). */}
                {canInvite && (
                  <button type="button" className={menuItem} onClick={() => (close(), setInviteOpen(true))}>
                    <MessageCircle className="size-5 shrink-0" aria-hidden /> {t("inviteFamily.invite")}
                  </button>
                )}
                {canClaim && (
                  <button type="button" className={menuItem} onClick={() => (close(), setClaimOpen(true))}>
                    <Flag className="size-5 shrink-0" aria-hidden /> {t("claim.button")}
                  </button>
                )}
                {/* One removal, which can be undone (audit item 47). Permanent deletion is on the
                    Removed people page; the server authorises both. */}
                {p.can_edit && (
                  <button type="button" className={`${menuItem} mt-1 border-t border-stone-200 !text-red-800`} onClick={() => (close(), setDeleting(true))}>
                    <UserMinus className="size-5 shrink-0" aria-hidden /> {t("person.removeFromTree")}
                  </button>
                )}
              </>
            )}
          </ActionMenu>
          {/* the way to put something right for someone who may not edit; everyone else finds it under "…" */}
          {!p.can_edit && (
            <Button variant="secondary" className="max-[26rem]:[&_svg]:hidden" icon={<MessageSquareWarning className="size-5" aria-hidden />} onClick={() => setCorrecting(true)}>
              {t("review.challengeTitle")}
            </Button>
          )}
        </div>
      </header>
      {canAsk && <AskRelativeDialog person={p} suggest={unknownFact(p)} open={asking} onClose={() => setAsking(false)} />}
      {correcting && <ChallengeDialog treeId={treeId} targetType="person" targetId={p.id} label={p.display_name} onClose={() => setCorrecting(false)} />}
      <PendingChangesNotice treeId={treeId} personId={p.id} />
      {p.is_minor && <GuardianCard treeId={treeId} personId={p.id} name={p.display_name} />}

      <Tabs label={t("person.sections")} tabs={MAIN_TABS.map((id) => ({ id, label: t(`profile.tab.${id}`) }))} active={MORE_TABS.includes(tab) ? "more" : tab} onChange={setTab}>
        {tab === "more" && <MoreSections allowed={allowed} onOpen={setTab} />}
        {MORE_TABS.includes(tab) && (
          <button type="button" className="mb-3 inline-flex min-h-11 items-center gap-1 text-base text-kumkum-800 underline" onClick={() => setTab("more")}>
            <ChevronLeft className="size-5" aria-hidden /> {t("profile.allSections")}
          </button>
        )}
        {tab === "overview" && (
          <>
            <OverviewTab person={p} />
            {canAsk && <PersonQuestions personId={p.id} />}
          </>
        )}
        {tab === "family" && <FamilyTab person={p} />}
        {tab === "addresses" && <AddressesContactsTab personId={p.id} canEdit={!!p.can_edit} />}
        {tab === "events" && <EventsTab person={p} />}
        {tab === "timeline" && <TimelineTab person={p} />}
        {tab === "photos" && (
          <div className="space-y-8">
            <PhotosTab person={p} />
            {can(Perm.DOCUMENT_UPLOAD) && (
              <Link to={`/t/${treeId}/album-scan?person=${p.id}`} className="inline-flex min-h-11 items-center gap-2 text-base text-kumkum-800 underline">
                <ScanLine className="size-5" aria-hidden /> {t("memories.scan")}
              </Link>
            )}
            <VoiceMemories personId={p.id} canAdd={can(Perm.DOCUMENT_UPLOAD)} />
          </div>
        )}
        {tab === "visualizations" && <VisualizationsTab person={p} />}
        {tab === "heritage" && <HeritageProfile subject={{ kind: "person", id: p.id }} canWrite={can(Perm.ASSERTION_WRITE)} />}
        {tab === "documents" && <DocumentsTab person={p} />}
        {tab === "astrology" && <AstrologyTab person={p} />}
        {tab === "property" && canProperty && <PropertyInterestsSection personId={p.id} />}
        {tab === "sources" && <SourcesTab personId={p.id} canEdit={!!p.can_edit} />}
        {tab === "households" && <HouseholdsTab person={p} />}
        {tab === "history" && <HistoryTab person={p} />}
        {tab === "privacy" && canPrivacy && <PrivacyTab person={p} isClaimant={isClaimant} />}
      </Tabs>

      {portraitOpen && <PortraitDialog person={p} onClose={() => setPortraitOpen(false)} />}
      {inviteOpen && <ClaimInviteDialog treeId={treeId} personId={p.id} personName={p.display_name} canOfferContributor={isAdmin} onClose={() => setInviteOpen(false)} />}
      {claimOpen && <ClaimDialog personId={p.id} name={p.display_name} onClose={() => setClaimOpen(false)} />}
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={t("person.removeTitle")}
        body={
          <>
            <span className="mb-2 block font-medium [overflow-wrap:anywhere]">{p.display_name}</span>
            {isAdmin ? t("person.removeBodyAdmin") : t("person.removeBody")}
          </>
        }
        confirmLabel={t("person.removeFromTree")}
        danger
        loading={del.isPending}
        onConfirm={() => {
          // awaited rather than a per-call onSuccess: see DeletePersonDialog
          void del
            .mutateAsync(p.id)
            .then(() => {
              forgetPerson(treeId, p.id);
              navigate(`/t/${treeId}/people`, { state: { removed: p.display_name } });
            })
            .catch(() => undefined); // shown by ErrorAlert below
        }}
      >
        {isAdmin && <Link className="mt-2 inline-block underline" to={`/t/${treeId}/admin/restore`}>{t("everyday.restorePeople")}</Link>}
        <ErrorAlert error={del.error} />
      </ConfirmDialog>
      {editOpen && p.can_edit && (
        <EditChooser
          person={p}
          onClose={() => setEditOpen(false)}
          onPart={setEditPart}
          onTab={setTab}
          onPhoto={() => setPortraitOpen(true)}
        />
      )}
      {editPart === "name" && <NameDialog personId={p.id} name={p.names?.find((n) => n.is_preferred) ?? p.names?.[0] ?? null} onClose={() => setEditPart(null)} />}
      {(editPart === "birth" || editPart === "death") && <VitalEventDialog person={p} kind={editPart} onClose={() => setEditPart(null)} />}
      {editPart === "details" && <EditDetailsDialog person={p} onClose={() => setEditPart(null)} />}
    </article>
  );
}

/**
 * "What would you like to change?" Every kind of change to a person, one tap from the header; the
 * same dialogs open from the pencils beside each fact (audit items 16 and 39).
 */
function EditChooser({ person: p, onClose, onPart, onTab, onPhoto }: { person: PersonOut; onClose: () => void; onPart: (part: "name" | "birth" | "death" | "details") => void; onTab: (tab: string) => void; onPhoto: () => void }) {
  const { t } = useTranslation();
  const hidden = [...(p.redacted_fields ?? []), ...(p.birth?.redacted_fields ?? [])];
  const birthHidden = ["birth_date_full", "birth_time", "birth_place_detail"].some((f) => hidden.includes(f));
  const rows: { id: string; label: string; hint: string; icon: typeof Edit3; go: () => void }[] = [
    { id: "name", label: t("ppl.edit.name"), hint: p.display_name, icon: Type, go: () => onPart("name") },
    ...(birthHidden ? [] : [{ id: "birth", label: t("ppl.edit.birth"), hint: t("ppl.edit.birthHint"), icon: Cake, go: () => onPart("birth") }]),
    ...(p.profile_status === "deceased" ? [{ id: "death", label: t("ppl.edit.death"), hint: t("ppl.edit.deathHint"), icon: Flower2, go: () => onPart("death") }] : []),
    { id: "details", label: t("ppl.edit.details"), hint: t("ppl.edit.detailsHint"), icon: ListChecks, go: () => onPart("details") },
    { id: "photo", label: t("ppl.edit.photo"), hint: t("ppl.edit.photoHint"), icon: Camera, go: onPhoto },
    { id: "family", label: t("profile.tab.family"), hint: t("ppl.edit.familyHint"), icon: Users, go: () => onTab("family") },
    { id: "events", label: t("profile.tab.events"), hint: t("ppl.edit.eventsHint"), icon: CalendarDays, go: () => onTab("events") },
    { id: "addresses", label: t("person.tab.addresses"), hint: t("profile.hint.addresses"), icon: Home, go: () => onTab("addresses") },
  ];
  return (
    <Dialog open onClose={onClose} title={t("ppl.edit.title")} size="sm">
      <ul className="-mx-2 divide-y divide-stone-100">
        {rows.map(({ id, label, hint, icon: Icon, go }) => (
          <li key={id}>
            <button
              type="button"
              className="flex min-h-14 w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-parchment"
              onClick={() => {
                onClose();
                go();
              }}
            >
              <Icon className="size-5 shrink-0 text-kumkum-800" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium">{label}</span>
                <span className="block text-sm text-ink-muted [overflow-wrap:anywhere]">{hint}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-ink-muted" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/** The sections most families open now and then, each with one plain sentence about it. */
function MoreSections({ allowed, onOpen }: { allowed: (id: string) => boolean; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {(Object.keys(MORE_GROUPS) as (keyof typeof MORE_GROUPS)[]).map((g) => (
        <section key={g} aria-labelledby={`more-${g}`}>
          <h2 id={`more-${g}`} className="mb-2 text-lg font-semibold">
            {t(`person.tabGroup.${g}`)}
          </h2>
          <ul className="card divide-y divide-stone-100">
            {MORE_GROUPS[g].filter(allowed).map((id) => (
              <li key={id}>
                <button type="button" className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-parchment" onClick={() => onOpen(id)}>
                  <span>
                    <span className="block text-base font-medium">{t(`person.tab.${id}`)}</span>
                    <span className="block text-sm text-ink-muted">{t(`profile.hint.${id}`)}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-ink-muted" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function SourcesTab({ personId, canEdit }: { personId: string; canEdit: boolean }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const events = usePersonEvents(treeId, personId);
  return (
    <section aria-labelledby="src-title" className="space-y-4">
      <h2 id="src-title" className="font-display text-lg font-semibold">
        {t("citations.forPerson")}
      </h2>
      <CitationList targetType="person" targetId={personId} canEditTarget={canEdit} />
      <h3 className="font-display font-semibold">{t("citations.forEvents")}</h3>
      {events.isLoading && <Spinner />}
      <ul className="space-y-3">
        {events.data?.map((e) => (
          <li key={e.id} className="card p-3">
            <p className="text-sm font-semibold">
              {t(`enum.eventType.${e.type}`)}
              {e.date && (
                <span className="ml-2 font-normal text-ink-muted">
                  <DateText date={e.date} showOriginal={false} />
                </span>
              )}
            </p>
            <CitationList targetType="event" targetId={e.id} canEditTarget={canEdit} />
          </li>
        ))}
      </ul>
      <Link to={`/t/${treeId}/sources`} className="inline-flex min-h-11 items-center text-base text-kumkum-800 underline">
        {t("sources.manage")}
      </Link>
    </section>
  );
}

function ClaimDialog({ personId, name, onClose }: { personId: string; name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const direct = can(Perm.TREE_MANAGE);
  const claim = useRequestClaim(treeId, personId, direct);
  const done = t(direct ? "claim.linked" : "claim.submitted");
  const [message, setMessage] = useState("");
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("claim.title", { name })}
      description={t(direct ? "claim.descriptionOwner" : "claim.description")}
      footer={
        claim.isSuccess ? (
          <Button onClick={onClose}>{t("common.close")}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button loading={claim.isPending} onClick={() => claim.mutate(message)}>
              {t(direct ? "claim.button" : "claim.submit")}
            </Button>
          </>
        )
      }
    >
      {claim.isSuccess ? (
        <p role="status" className="text-sm">
          {done}
        </p>
      ) : (
        <div className="space-y-3">
          {!direct && (
            <Field label={t("claim.message")} hint={t("claim.messageHint")}>
              {(p) => <TextArea {...p} value={message} onChange={(e) => setMessage(e.target.value)} />}
            </Field>
          )}
          <ErrorAlert error={claim.error} />
        </div>
      )}
      <LiveRegion message={claim.isSuccess ? done : ""} />
    </Dialog>
  );
}

/** Questions already sent about this person; nothing until there is one. */
function PersonQuestions({ personId }: { personId: string }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const questions = useQuestions(treeId, personId);
  if (!questions.data?.length) return null;
  return (
    <section className="card mt-6 p-5" aria-labelledby="person-questions">
      <h2 id="person-questions" className="mb-3 font-display text-xl font-semibold">
        {t("ppl.questionsAsked")}
      </h2>
      <QuestionInbox personId={personId} />
    </section>
  );
}
