import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Flag, MessageCircle, Network, Route, Trash2, UserMinus } from "lucide-react";
import { useMe } from "../../../api/hooks/auth";
import { useDeletePerson, usePerson, usePersonEvents } from "../../../api/hooks/people";
import { useRequestClaim } from "../../../api/hooks/heritage";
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
import { OverviewTab, EditDetailsDialog } from "./OverviewTab";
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
import { AstrologyTab } from "./AstrologyTab";
import { DocumentsTab, PropertyInterestsSection } from "./DocumentsTab";
import { ApiError } from "../../../api/client";
import { ClaimInviteDialog } from "../../../components/consent/ClaimInviteShare";
import { AddressesContactsTab } from "./AddressesContactsTab";

const TABS = ["overview", "family", "addresses", "events", "timeline", "photos", "heritage", "documents", "astrology", "property", "sources", "households", "visualizations", "history", "privacy"] as const;
/** How the sections outside the main tabs are grouped in the "More sections" menu, by meaning. */
const PRIMARY_TABS: string[] = ["overview", "family", "events", "photos"];
const TAB_GROUP: Partial<Record<(typeof TABS)[number], "life" | "heritage" | "records" | "views" | "care">> = {
  addresses: "life",
  timeline: "life",
  households: "life",
  heritage: "heritage",
  astrology: "heritage",
  documents: "records",
  sources: "records",
  property: "records",
  visualizations: "views",
  privacy: "care",
  history: "care",
};
type TabId = (typeof TABS)[number];

export function PersonProfilePage() {
  const { personId = "" } = useParams();
  const { t } = useTranslation();
  const { treeId, can, isAdmin } = useTreeCtx();
  const me = useMe();
  const person = usePerson(treeId, personId);
  const [params, setParams] = useSearchParams();
  const tab = (TABS as readonly string[]).includes(params.get("tab") ?? "") ? (params.get("tab") as TabId) : "overview";
  const [claimOpen, setClaimOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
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
  const isClaimant = !!me.data && p.claimed_by_user_id === me.data.id;
  const canPrivacy = can(Perm.PRIVACY_MANAGE) || isClaimant;
  const native = nativeScriptNames(p.names);
  const canProperty = can(Perm.PROPERTY_READ) || can(Perm.PROPERTY_WRITE);
  const visibleTabs = TABS.filter((id) => (id !== "privacy" || canPrivacy) && (id !== "property" || canProperty));
  const redacted = p.redacted_fields ?? [];

  return (
    <article aria-labelledby="person-name">
      <header className="mb-5 rounded-2xl border border-stone-200 bg-gradient-to-br from-white to-kumkum-50 p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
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
            <p className="mt-2 text-sm text-ink-muted">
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
          <div className="flex flex-wrap gap-2">
            <ButtonLink to={`/t/${treeId}/tree/${p.id}`} variant="secondary" size="sm" icon={<Network className="size-4" aria-hidden />}>
              {t("person.viewInTree")}
            </ButtonLink>
            <ButtonLink to={`/t/${treeId}/relationship?from=${p.id}`} variant="secondary" size="sm" icon={<Route className="size-4" aria-hidden />}>
              {t("person.howRelated")}
            </ButtonLink>
            {!p.claimed_by_user_id && (
              <Button variant="secondary" size="sm" icon={<Flag className="size-4" aria-hidden />} onClick={() => setClaimOpen(true)}>
                {t("claim.button")}
              </Button>
            )}
            {/* Hint only: the server re-checks write access, living status and age (ADR-0011). */}
            {!p.claimed_by_user_id && p.can_edit && p.profile_status !== "deceased" && (
              <Button variant="secondary" size="sm" icon={<MessageCircle className="size-4" aria-hidden />} onClick={() => setInviteOpen(true)}>
                {t("claimInvite.button")}
              </Button>
            )}
            {p.can_edit && <Button variant="secondary" size="sm" onClick={() => setEditingProfile(true)}>{t("everyday.editProfile")}</Button>}
            {(p.can_edit || can(Perm.TREE_MANAGE)) && <details className="relative">
              <summary className="cursor-pointer rounded-lg border border-stone-300 px-3 py-2 text-sm">{t("everyday.actions")}</summary>
            {/* Two different actions (ADR-0034): a restorable removal, and an irreversible deletion
                for tree admins. The server authorises both; these only hide what would be refused. */}
            {p.can_edit && (
              <Button variant="ghost" size="sm" icon={<UserMinus className="size-4" aria-hidden />} onClick={() => setDeleting(true)}>
                {t("person.removeFromTree")}
              </Button>
            )}
            {can(Perm.TREE_MANAGE) && (
              <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setErasing(true)}>
                {t("person.deletePerson")}
              </Button>
            )}
            </details>}
          </div>
        </div>
      </header>
      <PendingChangesNotice treeId={treeId} personId={p.id} />

      <Tabs
        label={t("everyday.moreSections")}
        primaryIds={PRIMARY_TABS}
        morePlaceholder={t("everyday.chooseSection", { count: visibleTabs.filter((id) => !PRIMARY_TABS.includes(id)).length })}
        tabs={visibleTabs.map((id) => {
          const group = TAB_GROUP[id];
          return { id, label: t(`person.tab.${id}`), group: group && t(`person.tabGroup.${group}`) };
        })}
        active={tab}
        onChange={(id) => {
          const next = new URLSearchParams(params);
          next.set("tab", id);
          setParams(next, { replace: true });
        }}
      >
        {tab === "overview" && <OverviewTab person={p} />}
        {tab === "family" && <FamilyTab person={p} />}
        {tab === "addresses" && <AddressesContactsTab personId={p.id} canEdit={!!p.can_edit} />}
        {tab === "events" && <EventsTab person={p} />}
        {tab === "timeline" && <TimelineTab person={p} />}
        {tab === "photos" && <PhotosTab person={p} />}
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

      {editingProfile && <EditDetailsDialog person={p} onClose={() => setEditingProfile(false)} />}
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
      <Link to={`/t/${treeId}/sources`} className="text-sm text-kumkum-800 underline">
        {t("sources.manage")}
      </Link>
    </section>
  );
}

function ClaimDialog({ personId, name, onClose }: { personId: string; name: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const claim = useRequestClaim(treeId, personId);
  const [message, setMessage] = useState("");
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("claim.title", { name })}
      description={t("claim.description")}
      footer={
        claim.isSuccess ? (
          <Button onClick={onClose}>{t("common.close")}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button loading={claim.isPending} onClick={() => claim.mutate(message)}>
              {t("claim.submit")}
            </Button>
          </>
        )
      }
    >
      {claim.isSuccess ? (
        <p role="status" className="text-sm">
          {t("claim.submitted")}
        </p>
      ) : (
        <div className="space-y-3">
          <Field label={t("claim.message")} hint={t("claim.messageHint")}>
            {(p) => <TextArea {...p} value={message} onChange={(e) => setMessage(e.target.value)} />}
          </Field>
          <ErrorAlert error={claim.error} />
        </div>
      )}
      <LiveRegion message={claim.isSuccess ? t("claim.submitted") : ""} />
    </Dialog>
  );
}
