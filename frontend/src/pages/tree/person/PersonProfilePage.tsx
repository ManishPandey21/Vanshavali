import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, ChevronLeft, ChevronRight, Edit3, Flag, MessageCircle,
  MessageCircleQuestion, MoreHorizontal, Network, Route, ScanLine, Trash2, UserMinus } from "lucide-react";
import { useClaims } from "../../../api/hooks/trees";
import { PersonAvatar } from "../../../components/person/PersonAvatar";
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
import { OverviewTab } from "./OverviewTab";
import { HistoryTab } from "./HistoryTab";
import { PendingChangesNotice } from "../../../components/review/PendingChangesNotice";
import { TimelineTab } from "./TimelineTab";
import { EventsTab } from "./EventsTab";
import { PhotosTab } from "./PhotosTab";
import { VisualizationsTab } from "./VisualizationsTab";
import { FamilyTab } from "./FamilyTab";
import { HouseholdsTab } from "./HouseholdsTab";
import { PrivacyTab } from "./PrivacyTab";
import { DeletePersonDialog } from "./ErasePanel";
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
  if (!p.occupation) return "occupation";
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
  const [wantsEdit, setEditing] = useState(params.get("edit") === "1"); // "Edit" on the person's card in the tree
  const [portraitOpen, setPortraitOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [erasing, setErasing] = useState(false);
  const del = useDeletePerson(treeId);
  const navigate = useNavigate();

  useEffect(() => {
    if (person.data) rememberPerson(treeId, person.data.id);
    if (person.error instanceof ApiError && person.error.status === 404) forgetPerson(treeId, personId);
  }, [person.data, person.error, treeId, personId]);

  if (person.isLoading) return <Spinner />;
  if (person.error || !person.data) return <ErrorAlert error={person.error} />;
  const p = person.data;
  const editing = wantsEdit && !!p.can_edit;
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
  const canInvite = !p.claimed_by_user_id && p.can_edit && p.profile_status !== "deceased";
  // someone who may add to this profile may also ask a relative about it (ADR-0044)
  const canAsk = !!p.can_edit && can(Perm.PERSON_WRITE);
  const redacted = p.redacted_fields ?? [];

  return (
    <article aria-labelledby="person-name">
      <header className="mb-5 rounded-2xl border border-stone-200 bg-gradient-to-br from-white to-kumkum-50 p-4 sm:p-6">
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-4 sm:gap-6">
            <div className="flex shrink-0 flex-col items-center gap-1">
              <PersonAvatar name={p.display_name} sex={p.sex_at_birth} photoId={p.portrait_document_id} size="xl" />
              {p.can_edit && (
                <button type="button" className="min-h-11 px-1 text-sm font-medium text-kumkum-800 underline" onClick={() => setPortraitOpen(true)}>
                  {p.portrait_document_id ? t("portrait.change") : t("portrait.add")}
                </button>
              )}
            </div>
          <div className="min-w-0">
            <h1 id="person-name" lang={langOfText(p.display_name)} dir={dirOfText(p.display_name)} className="font-display text-2xl font-bold sm:text-3xl">
              {p.display_name}
            </h1>
            {native.length > 0 && (
              <p className="mt-1 flex flex-wrap gap-x-3 text-lg text-ink">
                {native.map((n) => (
                  <span key={n.id} lang={n.language ?? undefined} dir={n.script === "Arab" ? "rtl" : undefined}>
                    {nameText(n)}
                  </span>
                ))}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <PersonBadges person={p} />
              {p.privacy_level && <PrivacyBadge level={p.privacy_level} />}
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
          <div className="flex flex-wrap gap-2">
            {canClaim && (
              <Button icon={<Flag className="size-5" aria-hidden />} onClick={() => setClaimOpen(true)}>
                {t("claim.button")}
              </Button>
            )}
            <ButtonLink to={`/t/${treeId}/tree/${p.id}`} variant="secondary" icon={<Network className="size-5" aria-hidden />}>
              {t("person.viewInTree")}
            </ButtonLink>
            <ButtonLink to={`/t/${treeId}/relationship?from=${p.id}`} variant="secondary" icon={<Route className="size-5" aria-hidden />}>
              {t("person.howRelated")}
            </ButtonLink>
            {canAsk && (
              <Button variant="secondary" icon={<MessageCircleQuestion className="size-5" aria-hidden />} onClick={() => setAsking(true)}>
                {t("profile.askRelative")}
              </Button>
            )}
            {/* Hint only: the server re-checks write access, living status and age (ADR-0011). */}
            {canInvite && (
              <Button variant="secondary" icon={<MessageCircle className="size-5" aria-hidden />} onClick={() => setInviteOpen(true)}>
                {t("inviteFamily.invite")}
              </Button>
            )}
            {p.can_edit && (
              <Button
                variant={editing ? "primary" : "secondary"}
                aria-pressed={editing}
                icon={editing ? <Check className="size-5" aria-hidden /> : <Edit3 className="size-5" aria-hidden />}
                onClick={() => {
                  if (!editing && !["overview", "family", "events"].includes(tab)) setTab("overview");
                  setEditing(!editing);
                }}
              >
                {editing ? t("profile.doneEditing") : t("common.edit")}
              </Button>
            )}
            {(p.can_edit || can(Perm.TREE_MANAGE)) && <details className="relative">
              <summary aria-label={t("everyday.actions")} className="grid size-11 cursor-pointer list-none place-items-center rounded-lg border border-stone-400 bg-white hover:bg-parchment-deep [&::-webkit-details-marker]:hidden">
                <MoreHorizontal className="size-5" aria-hidden />
              </summary>
              <div className="absolute right-0 z-20 mt-1 flex w-64 flex-col items-stretch rounded-xl border border-stone-200 bg-white p-2 shadow-lg max-sm:right-auto max-sm:left-0">
            {/* Two different actions (ADR-0034): a restorable removal, and an irreversible deletion
                for tree admins. The server authorises both; these only hide what would be refused. */}
            {p.can_edit && (
              <Button variant="ghost" className="!justify-start" icon={<UserMinus className="size-4" aria-hidden />} onClick={() => setDeleting(true)}>
                {t("person.removeFromTree")}
              </Button>
            )}
            {can(Perm.TREE_MANAGE) && (
              <Button variant="ghost" className="!justify-start" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setErasing(true)}>
                {t("person.deletePerson")}
              </Button>
            )}
              </div>
            </details>}
          </div>
        </div>
      </header>
      {canAsk && <AskRelativeDialog person={p} suggest={unknownFact(p)} open={asking} onClose={() => setAsking(false)} />}
      <PendingChangesNotice treeId={treeId} personId={p.id} />

      {editing && (
        <p role="status" className="mb-3 rounded-lg bg-haldi-100 px-3 py-2 text-base">
          {t("profile.editingHint")}
        </p>
      )}
      <Tabs label={t("person.sections")} tabs={MAIN_TABS.map((id) => ({ id, label: t(`profile.tab.${id}`) }))} active={MORE_TABS.includes(tab) ? "more" : tab} onChange={setTab}>
        {tab === "more" && <MoreSections allowed={allowed} onOpen={setTab} />}
        {MORE_TABS.includes(tab) && (
          <button type="button" className="mb-3 inline-flex min-h-11 items-center gap-1 text-base text-kumkum-800 underline" onClick={() => setTab("more")}>
            <ChevronLeft className="size-5" aria-hidden /> {t("profile.allSections")}
          </button>
        )}
        {tab === "overview" && (
          <>
            <OverviewTab person={p} editing={editing} />
            {canAsk && <PersonQuestions personId={p.id} />}
          </>
        )}
        {tab === "family" && <FamilyTab person={p} editing={editing} />}
        {tab === "addresses" && <AddressesContactsTab personId={p.id} canEdit={!!p.can_edit} />}
        {tab === "events" && <EventsTab person={p} editing={editing} />}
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
            <span className="mb-2 block font-medium">{p.display_name}</span>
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
              navigate(`/t/${treeId}/people`);
            })
            .catch(() => undefined); // shown by ErrorAlert below
        }}
      >
        {isAdmin && <Link className="mt-2 inline-block underline" to={`/t/${treeId}/admin/restore`}>{t("everyday.restorePeople")}</Link>}
        <ErrorAlert error={del.error} />
      </ConfirmDialog>
      {erasing && <DeletePersonDialog person={p} onClose={() => setErasing(false)} />}
    </article>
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
        {t("nav.questions")}
      </h2>
      <QuestionInbox personId={personId} />
    </section>
  );
}
