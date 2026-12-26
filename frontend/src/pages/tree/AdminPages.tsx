import { TreeKinshipCard } from "../../components/culture/KinshipSettings";
import { OffersCard } from "../../components/culture/OffersCard";
import { CalendarSettingsCard } from "../../components/culture/CalendarSettingsCard";
import { useSetReviewPolicy } from "../../api/hooks/review";
import { Fragment, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Check, Globe2, Trash2, UserPlus, X } from "lucide-react";
import type { AuditEventOut, AuditPersonOut, ClaimOut, MemberOut, MemberUpdate, PersonSummary, PrivacyLevel, PublicMode, ReviewPolicy, Role } from "../../api/types";
import { PersonPicker } from "../../components/pickers";
import {
  useAdminNominations,
  useAudit,
  useClaims,
  useMembers,
  useRemoveMember,
  useReviewClaim,
  useUpdateMember,
  useUpdateTree,
} from "../../api/hooks/trees";
import { useBranches } from "../../api/hooks/family";
import { useMe } from "../../api/hooks/auth";
import { useDeletedPeople, usePerson, useRestorePerson } from "../../api/hooks/people";
import { formatDay, formatMoment, lifespan } from "../../lib/dates";
import { sentence } from "../../lib/sentence";
import { useTreeCtx } from "../../lib/tree-context";
import { Perm } from "../../lib/permissions";
import { PRIVACY_LEVELS } from "../../components/person/PersonForm";
import { Button, ButtonLink } from "../../components/ui/Button";
import { ConfirmDialog, Dialog } from "../../components/ui/Dialog";
import { EmptyState, ErrorAlert, LiveRegion, PageHeader, PageSkeleton, Spinner } from "../../components/ui/feedback";
import { Field, Select, TextArea, TextInput } from "../../components/ui/form";
import { Badge } from "../../components/ui/Badge";
import { FamilyMoment } from "../../components/consent/FamilyMoment";
import { WhatsAppLink } from "../../components/consent/WhatsAppLink";
import { DeletePersonDialog } from "./person/ErasePanel";
import { AccessPicker } from "../../components/tree/AccessPicker";
import { AdminNominationsPanel, NominateDialog } from "../../components/tree/AdminNominations";

export function MembersPage() {
  const { t, i18n } = useTranslation();
  const { treeId, can, tree } = useTreeCtx();
  const members = useMembers(treeId);
  const me = useMe();
  const [editing, setEditing] = useState<MemberOut | null>(null);
  const [removing, setRemoving] = useState<MemberOut | null>(null);
  const remove = useRemoveMember(treeId);
  const manage = can(Perm.MEMBERS_MANAGE);
  // only a family admin nominates (ADR-0006 amendment of 9 Nov 2026); an owner grants the role directly
  const canNominate = (tree.my_roles ?? []).includes("FAMILY_ADMIN");
  const nominations = useAdminNominations(treeId);
  const nominated = new Set((nominations.data ?? []).map((n) => n.nominee_membership_id));
  const [nominating, setNominating] = useState<MemberOut | null>(null);
  return (
    <div>
      <PageHeader
        title={t("members.title")}
        subtitle={t("members.subtitle")}
        actions={
          manage ? (
            <ButtonLink to={`/t/${treeId}/invite`} icon={<UserPlus className="size-5" aria-hidden />}>
              {t("invitations.create")}
            </ButtonLink>
          ) : undefined
        }
      />
      <AdminNominationsPanel />
      {members.isLoading && <PageSkeleton kind="list" />}
      <ErrorAlert error={members.error || remove.error} />
      {/* One table for everybody. On a phone each member is a card, with its actions in full view
          (audit item 55); browsers keep telling a screen reader that it is a table. */}
      {members.data && (
        <table className="block w-full text-base md:table md:overflow-hidden md:rounded-xl md:border md:border-stone-200 md:bg-white">
          <caption className="sr-only">{t("members.title")}</caption>
          <thead className="sr-only md:not-sr-only md:table-header-group md:bg-parchment md:text-left md:text-sm md:text-ink-muted">
            <tr>
              {["name", "roles", "since"].map((c) => (
                <th key={c} scope="col" className="px-4 py-2 font-semibold">
                  {t(`members.${c}`)}
                </th>
              ))}
              {manage && (
                <th scope="col" className="px-4 py-2">
                  <span className="sr-only">{t("common.actions")}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="block space-y-3 md:table-row-group md:divide-y md:divide-stone-200">
            {members.data.map((m) => {
              const mayNominate = canNominate && m.user_id !== me.data?.id && !m.roles.some((r) => r === "OWNER" || r === "FAMILY_ADMIN") && !nominated.has(m.id);
              const mayRemove = m.can_manage && m.user_id !== me.data?.id;
              return (
                <tr key={m.id} className="card block space-y-2 p-4 md:table-row md:rounded-none md:border-x-0 md:p-0 md:shadow-none">
                  <td className="block md:table-cell md:px-4 md:py-3">
                    <p className="font-semibold [overflow-wrap:anywhere]">
                      {m.display_name} {m.user_id === me.data?.id && <Badge tone="green">{t("members.you")}</Badge>}
                    </p>
                    {m.email && <p className="text-sm [overflow-wrap:anywhere] text-ink-muted">{m.email}</p>}
                    {m.linked_person_id && <LinkedPerson personId={m.linked_person_id} />}
                  </td>
                  <td className="block md:table-cell md:px-4 md:py-3">
                    <div className="flex flex-wrap gap-1">
                      {m.roles.map((r) => (
                        <Badge key={r} tone="saffron">
                          {t(`enum.role.${r}`)}
                        </Badge>
                      ))}
                      {m.branch_id && <Badge tone="violet">{t("members.branchScoped")}</Badge>}
                    </div>
                  </td>
                  <td className="block text-sm text-ink-muted md:table-cell md:px-4 md:py-3">
                    <span className="md:hidden" aria-hidden>
                      {t("members.since")}:{" "}
                    </span>
                    {formatDay(m.created_at, i18n.language)}
                  </td>
                  {manage && (
                    <td className={`md:table-cell md:px-4 md:py-3 ${mayNominate || m.can_manage ? "block border-t border-stone-200 pt-3 md:border-t-0" : "hidden"}`}>
                      <div className="flex flex-wrap gap-2 md:justify-end">
                        {m.can_manage && (
                          <Button size="sm" variant="secondary" onClick={() => setEditing(m)}>
                            {t("members.changeRoles")}
                          </Button>
                        )}
                        {mayNominate && (
                          <Button size="sm" variant="secondary" onClick={() => setNominating(m)} aria-label={t("nominations.nominateNamed", { name: m.display_name })}>
                            {t("nominations.nominate")}
                          </Button>
                        )}
                        {mayRemove && (
                          <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setRemoving(m)} aria-label={t("members.removeNamed", { name: m.display_name })}>
                            {t("members.remove")}
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {editing && <EditMemberDialog member={editing} onClose={() => setEditing(null)} />}
      {nominating && <NominateDialog member={nominating} onClose={() => setNominating(null)} />}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={t("members.removeTitle", { name: removing?.display_name ?? "" })}
        body={t("members.removeBody")}
        confirmLabel={t("members.remove")}
        danger
        loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id, { onSuccess: () => setRemoving(null) })}
      >
        <ErrorAlert error={remove.error} />
      </ConfirmDialog>
    </div>
  );
}

function LinkedPerson({ personId }: { personId: string }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const p = usePerson(treeId, personId);
  if (!p.data) return null;
  return (
    <p className="text-sm">
      {t("members.linkedTo")}{" "}
      <Link className="text-kumkum-800 underline" to={`/t/${treeId}/people/${personId}`}>
        {p.data.display_name}
      </Link>
    </p>
  );
}

function EditMemberDialog({ member, onClose }: { member: MemberOut; onClose: () => void }) {
  const { t } = useTranslation();
  const { treeId, isAdmin, tree } = useTreeCtx();
  const me = useMe();
  const update = useUpdateMember(treeId);
  // nobody changes their own roles, except an owner (ADR-0006); the server refuses it too
  const ownRolesLocked = member.user_id === me.data?.id && !(tree.my_roles ?? []).includes("OWNER");
  const branches = useBranches(treeId);
  const linked = usePerson(treeId, member.linked_person_id ?? undefined);
  const [roles, setRoles] = useState<Role[]>(member.roles);
  const [branch, setBranch] = useState(member.branch_id ?? "");
  const [person, setPerson] = useState<PersonSummary | null | undefined>(undefined);
  // Only admins may link a member to a person, and never on their own membership (self-linking
  // goes through a profile claim that another admin reviews).
  const canLink = isAdmin && member.user_id !== me.data?.id;
  const currentLinked = person === undefined ? (linked.data ?? null) : person;
  const submit = () => {
    if (!roles.length) return;
    const body: MemberUpdate = { branch_id: branch || null, clear_branch: !branch && !!member.branch_id };
    if (!ownRolesLocked) body.roles = roles;
    if (canLink && person !== undefined) {
      if (person) body.linked_person_id = person.id;
      else body.clear_linked_person = true;
    }
    update.mutate({ id: member.id, body }, { onSuccess: onClose });
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("members.editTitle", { name: member.display_name })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button onClick={submit} loading={update.isPending} disabled={!roles.length}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <AccessPicker value={roles} onChange={setRoles} legend={t("access.legend")} locked={ownRolesLocked} />
        {ownRolesLocked && <p className="text-sm text-ink-muted">{t("members.ownRolesLocked")}</p>}
        {!roles.length && <p className="field-error">{t("members.atLeastOneRole")}</p>}
        <Field label={t("members.branchScope")} hint={t("members.branchScopeHint")}>
          {(p) => (
            <Select {...p} value={branch} onChange={(e) => setBranch(e.target.value)}>
              <option value="">{t("members.wholeTree")}</option>
              {branches.data?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {canLink && <PersonPicker treeId={treeId} label={t("members.linkedPerson")} value={currentLinked} onChange={setPerson} hint={t("members.linkedPersonHint")} />}
        <ErrorAlert error={update.error} />
      </div>
    </Dialog>
  );
}

const AUDIT_AREAS = ["person", "relationship", "event", "document", "member", "question", "heritage", "household", "branch", "property", "source", "consent", "profile", "grant", "tree"] as const;

/** "You added a person", the day under it, and the technical record one tap away (UX audit B10). */
function AuditRow({ event: e, mine }: { event: AuditEventOut; mine: boolean }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const who = mine ? t("audit.who.you") : e.actor_name ? t("audit.who.other", { name: e.actor_name }) : t("audit.who.system");
  const code = e.action.replace(".", "_");
  const people = e.people ?? [];
  const link = (p: AuditPersonOut) =>
    p.removed ? (
      <strong className="font-semibold">{p.display_name}</strong>
    ) : (
      <Link to={`/t/${treeId}/people/${p.id}`} className="font-medium text-kumkum-800 underline">
        {p.display_name}
      </Link>
    );
  // a sentence of its own where we have one for this action and know everybody in it
  const own = people.length && people.length <= 2 ? `ppl.did.${code}.${people.length}` : "";
  const did = t(`audit.did.${code}`, { defaultValue: t("audit.did.other") });
  const said =
    own && i18n.exists(own) ? (
      sentence(t, own, { who: <strong className="font-semibold">{who}</strong>, a: link(people[0]), b: people[1] ? link(people[1]) : null })
    ) : (
      <>
        {sentence(t, "audit.sentence", { who: <strong className="font-semibold">{who}</strong> }, { did })}
        {people.length > 0 && (
          <>
            {" ("}
            {people.map((p, i) => (
              <Fragment key={p.id}>
                {i > 0 && ", "}
                {link(p)}
              </Fragment>
            ))}
            {")"}
          </>
        )}
      </>
    );
  return (
    <li className="px-4 py-3">
      <p className="text-base [overflow-wrap:anywhere]">{said}</p>
      <div className="flex flex-wrap items-center gap-x-4 text-sm text-ink-muted">
        <time dateTime={e.created_at}>{formatMoment(e.created_at, i18n.language)}</time>
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center underline">{t("audit.record")}</summary>
          <p className="pb-2">
            <code className="rounded bg-parchment px-1.5 py-0.5">{e.action}</code> {e.summary}
          </p>
          {Object.keys(e.details ?? {}).length > 0 && <p className="pb-2 font-mono break-all">{JSON.stringify(e.details)}</p>}
        </details>
      </div>
    </li>
  );
}

export function AuditPage() {
  const { t } = useTranslation();
  const me = useMe();
  const { treeId, can } = useTreeCtx();
  const [action, setAction] = useState("");
  const audit = useAudit(treeId, action || undefined);
  if (!can(Perm.AUDIT_READ)) return <Navigate to={`/t/${treeId}`} replace />;
  const items = audit.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div>
      <PageHeader title={t("audit.title")} subtitle={t("audit.subtitle")} />
      <div className="mb-4 max-w-xs">
        <Field label={t("audit.filter")}>
          {(p) => (
            <Select {...p} value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="">{t("audit.area.all")}</option>
              {AUDIT_AREAS.map((a) => (
                <option key={a} value={a}>
                  {t(`audit.area.${a}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {audit.isLoading && <Spinner />}
      <ErrorAlert error={audit.error} />
      <ol className="card divide-y divide-stone-100">
        {items.map((e) => (
          <AuditRow key={e.id} event={e} mine={!!me.data && e.actor_user_id === me.data.id} />
        ))}
        {audit.data && items.length === 0 && <li className="px-4 py-3 text-sm text-ink-muted">{t("audit.none")}</li>}
      </ol>
      {audit.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" loading={audit.isFetchingNextPage} onClick={() => void audit.fetchNextPage()}>
            {t("common.loadMore")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { treeId, tree, can } = useTreeCtx();
  const update = useUpdateTree(treeId);
  const [name, setName] = useState(tree.name);
  const [description, setDescription] = useState(tree.description ?? "");
  const [privacy, setPrivacy] = useState<PrivacyLevel>(tree.default_person_privacy);
  const [publicMode, setPublicMode] = useState<PublicMode>(tree.public_mode);
  const [confirmPublic, setConfirmPublic] = useState(false);
  const [saved, setSaved] = useState("");
  if (!can(Perm.TREE_MANAGE)) return <Navigate to={`/t/${treeId}`} replace />;
  const save = (mode: PublicMode) =>
    update.mutate(
      { name: name.trim(), description: description.trim() || null, default_person_privacy: privacy, public_mode: mode },
      { onSuccess: () => setSaved(t("common.saved")) },
    );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (publicMode === "DECEASED_ONLY" && tree.public_mode !== "DECEASED_ONLY") setConfirmPublic(true);
    else save(publicMode);
  };
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("settings.title")} />
      <form onSubmit={submit} className="card space-y-4 p-5" noValidate>
        <Field label={t("trees.name")} required error={!name.trim() ? t("common.required") : null}>
          {(p) => <TextInput {...p} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t("trees.description")}>{(p) => <TextArea {...p} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
        <Field label={t("settings.defaultPrivacy")} hint={t(`enum.privacyHint.${privacy}`)}>
          {(p) => (
            <Select {...p} value={privacy} onChange={(e) => setPrivacy(e.target.value as PrivacyLevel)}>
              {PRIVACY_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {t(`enum.privacy.${l}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <fieldset className="rounded-lg border border-stone-300 p-3">
          <legend className="px-1 text-base font-semibold">{t("settings.publicMode")}</legend>
          <div className="space-y-2 text-base">
            <label className="flex items-start gap-2">
              <input type="radio" name="public_mode" className="mt-1 accent-kumkum-700" checked={publicMode === "OFF"} onChange={() => setPublicMode("OFF")} />
              <span>
                <span className="font-medium">{t("enum.publicMode.OFF")}</span>
                <span className="block text-base text-ink-muted">{t("settings.publicOffHint")}</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="public_mode" className="mt-1 accent-kumkum-700" checked={publicMode === "DECEASED_ONLY"} onChange={() => setPublicMode("DECEASED_ONLY")} />
              <span>
                <span className="font-medium">{t("enum.publicMode.DECEASED_ONLY")}</span>
                <span className="block text-base text-ink-muted">{t("settings.publicDeceasedHint")}</span>
              </span>
            </label>
          </div>
          {publicMode === "DECEASED_ONLY" && (
            <p className="mt-3 flex items-start gap-2 rounded-lg bg-haldi-100 p-3 text-base text-haldi-700">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t("settings.publicWarning")}
            </p>
          )}
          {tree.public_mode === "DECEASED_ONLY" && (
            <p className="mt-2 flex items-center gap-1 text-base">
              <Globe2 className="size-3.5" aria-hidden />
              <Link to={`/p/${tree.slug}`} className="text-kumkum-800 underline">
                {t("settings.viewPublic", { slug: tree.slug })}
              </Link>
            </p>
          )}
        </fieldset>
        <ErrorAlert error={update.error} />
        <LiveRegion message={saved} />
        <Button type="submit" loading={update.isPending}>
          {t("common.save")}
        </Button>
      </form>
      <ReviewPolicyCard />
      <TreeKinshipCard />
      <OffersCard />
      <CalendarSettingsCard />
      <ConfirmDialog
        open={confirmPublic}
        onClose={() => setConfirmPublic(false)}
        title={t("settings.confirmPublicTitle")}
        body={t("settings.confirmPublicBody")}
        confirmLabel={t("settings.confirmPublic")}
        loading={update.isPending}
        onConfirm={() => {
          setConfirmPublic(false);
          save("DECEASED_ONLY");
        }}
      />
    </div>
  );
}

/** A relative let in within the last week: worth telling them, in case our own message did not arrive. */
const justApproved = (c: ClaimOut) => c.status === "approved" && c.kind === "claim" && !!c.via_invite && !!c.reviewed_at && Date.now() - new Date(c.reviewed_at).getTime() < 7 * 86_400_000;

export function ClaimsPage() {
  const { t, i18n } = useTranslation();
  const { treeId, isAdmin } = useTreeCtx();
  const claims = useClaims(treeId);
  const review = useReviewClaim(treeId);
  const me = useMe();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [erasing, setErasing] = useState<string | null>(null);
  // the first relative who comes in is a moment for the family; later ones are ordinary good news
  const [welcomed, setWelcomed] = useState<{ name: string | null; first: boolean } | null>(null);
  const approve = (c: ClaimOut) => {
    if (c.kind === "guardian") return review.mutate({ id: c.id, approve: true, note: notes[c.id] }); // nobody joins: a child's permission is confirmed
    const first = !claims.data?.some((o) => o.kind === "claim" && o.status === "approved" && o.via_invite);
    review.mutate({ id: c.id, approve: true, note: notes[c.id] }, { onSuccess: () => setWelcomed({ name: c.claimant_name ?? null, first: first && !!c.via_invite }) });
  };
  const youreIn = (
    <WhatsAppLink message={t("join.approved.message", { url: window.location.origin })}>{t("join.approved.button")}</WhatsAppLink>
  );
  return (
    <div>
      <PageHeader title={t("claims.title")} subtitle={isAdmin ? t("claims.subtitleAdmin") : t("claims.subtitleMine")} />
      {claims.isLoading && <PageSkeleton kind="list" />}
      <ErrorAlert error={claims.error || review.error} />
      {welcomed && (
        <div className="mb-5">
          <FamilyMoment title={welcomed.first ? t("join.approved.first") : welcomed.name ? t("join.approved.title", { name: welcomed.name }) : t("join.approved.titleAnyone")}>
            <p>{t("join.approved.body")}</p>
            <div className="mt-3">{youreIn}</div>
          </FamilyMoment>
        </div>
      )}
      {claims.data?.length === 0 && <EmptyState title={t("claims.none")} />}
      <ul className="space-y-3">
        {claims.data?.map((c) => (
          <li key={c.id} className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ClaimPerson personId={c.person_id} />
              <span className="flex flex-wrap gap-1">
                {c.kind === "guardian" && <Badge tone="blue">{t("claims.guardianBadge")}</Badge>}
                {c.kind === "removal" && <Badge tone="red">{t("claims.removalBadge")}</Badge>}
                <Badge tone={c.status === "approved" ? "green" : c.status === "rejected" ? "red" : "saffron"}>{t(`enum.claimStatus.${c.status}`)}</Badge>
              </span>
            </div>
            {c.kind === "removal" && c.status === "requested" && <p className="mt-2 rounded-lg bg-parchment-deep p-2 text-sm">{t("claims.removalExplain")}</p>}
            {c.kind === "guardian" && c.status === "requested" && <p className="mt-2 max-w-[68ch] text-base">{t(c.user_id === me.data?.id ? "claims.guardianOwn" : "claims.guardianExplain")}</p>}
            {c.claimant_name && (
              <p className="mt-1 text-base">
                {t("claims.claimant", { name: c.claimant_name })}
                {c.claimant_email && <span className="text-ink-muted"> · {c.claimant_email}</span>}
              </p>
            )}
            {c.via_invite && c.kind !== "guardian" && c.status === "requested" && (
              <p className="mt-1 text-sm text-ink-muted">{t("claims.viaInvite")}</p>
            )}
            <p className="mt-1 text-sm text-ink-muted">{formatMoment(c.created_at, i18n.language)}</p>
            {c.message && <p className="mt-2 text-base">“{c.message}”</p>}
            {c.review_note && (
              <p className="mt-1 text-sm text-ink-muted">
                {t("claims.reviewNote")}: {c.review_note}
              </p>
            )}
            {isAdmin && !welcomed && justApproved(c) && <div className="mt-3">{youreIn}</div>}
            {isAdmin && c.status === "requested" && !(c.kind === "guardian" && c.user_id === me.data?.id) && (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                <Field label={t("claims.note")} className="flex-1">
                  {(p) => <TextInput {...p} value={notes[c.id] ?? ""} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} />}
                </Field>
                {c.kind === "removal" ? (
                  <>
                    <Button variant="danger" icon={<Trash2 className="size-4" aria-hidden />} loading={review.isPending} onClick={() => setErasing(c.id)}>
                      {t("claims.erase")}
                    </Button>
                    <Button variant="secondary" icon={<X className="size-4" aria-hidden />} loading={review.isPending} onClick={() => review.mutate({ id: c.id, approve: false, note: notes[c.id] })}>
                      {t("claims.keep")}
                    </Button>
                  </>
                ) : (
                  <>
                    <Button icon={<Check className="size-4" aria-hidden />} loading={review.isPending} onClick={() => approve(c)}>
                      {t(c.kind === "guardian" ? "claims.guardianConfirm" : "claims.approve")}
                    </Button>
                    <Button variant="secondary" icon={<X className="size-4" aria-hidden />} loading={review.isPending} onClick={() => review.mutate({ id: c.id, approve: false, note: notes[c.id] })}>
                      {t("claims.reject")}
                    </Button>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={erasing !== null}
        onClose={() => setErasing(null)}
        danger
        loading={review.isPending}
        title={t("claims.eraseTitle")}
        body={t("claims.eraseBody")}
        confirmLabel={t("claims.erase")}
        onConfirm={() => erasing && review.mutate({ id: erasing, approve: true, note: notes[erasing] }, { onSuccess: () => setErasing(null) })}
      />
    </div>
  );
}

function ClaimPerson({ personId }: { personId: string }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const p = usePerson(treeId, personId);
  return p.data ? (
    <Link className="font-medium text-kumkum-800 underline" to={`/t/${treeId}/people/${personId}`}>
      {p.data.display_name}
    </Link>
  ) : (
    <span className="italic text-ink-muted">{t("person.privatePerson")}</span>
  );
}

/** Recycle bin for people (tree admins): soft-deleted people, restorable with all their records. */
export function RestorePeoplePage() {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const allowed = can(Perm.TREE_MANAGE);
  const deleted = useDeletedPeople(treeId, allowed);
  const restore = useRestorePerson(treeId);
  const [erasing, setErasing] = useState<PersonSummary | null>(null);
  const [erased, setErased] = useState("");
  if (!allowed) return <Navigate to={`/t/${treeId}`} replace />;
  const items = deleted.data ?? [];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("restore.title")} subtitle={t("restore.subtitle")} />
      {deleted.isLoading && <Spinner />}
      <ErrorAlert error={deleted.error || restore.error} />
      {deleted.data && items.length === 0 && <EmptyState title={t("restore.none")} />}
      {items.length > 0 && (
        <ul className="card divide-y divide-stone-100">
          {items.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
              <span className="min-w-0 basis-48 grow [overflow-wrap:anywhere]">
                <span className="text-base font-medium">{p.display_name}</span>
                {lifespan(p, t) && <span className="ml-1 text-sm text-ink-muted">({lifespan(p, t)})</span>}
              </span>
              <span className="flex flex-wrap gap-2">
                <Button variant="secondary" loading={restore.isPending && restore.variables === p.id} onClick={() => restore.mutate(p.id)}>
                  {t("restore.restore")}
                </Button>
                <Button variant="ghost" className="!text-red-800" onClick={() => setErasing(p)} aria-label={t("ppl.eraseNamed", { name: p.display_name })}>
                  {t("erase.submit")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {erasing && (
        <DeletePersonDialog
          person={erasing}
          onClose={() => setErasing(null)}
          onDone={() => {
            setErased(t("ppl.erased", { name: erasing.display_name }));
            setErasing(null);
          }}
        />
      )}
      <LiveRegion message={erased || (restore.isSuccess ? t("restore.restored") : "")} />
    </div>
  );
}


/** Which changes need family review (ADR-0021 §1). Off by default: nothing changes until chosen. */
function ReviewPolicyCard() {
  const { t } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const set = useSetReviewPolicy(treeId);
  const [policy, setPolicy] = useState<ReviewPolicy>(tree.review_policy ?? "off");
  const [saved, setSaved] = useState("");
  return (
    <section className="card mt-4 space-y-3 p-5" aria-labelledby="review-policy-title">
      <h2 id="review-policy-title" className="font-display text-lg font-semibold">
        {t("review.policyTitle")}
      </h2>
      <p className="text-sm text-ink-muted">{t("review.policyIntro")}</p>
      <fieldset className="space-y-2 text-sm">
        <legend className="sr-only">{t("review.policyTitle")}</legend>
        {(["off", "structure", "all"] as ReviewPolicy[]).map((p) => (
          <label key={p} className="flex items-start gap-2">
            <input type="radio" name="review_policy" className="mt-1 accent-kumkum-700" checked={policy === p} onChange={() => setPolicy(p)} />
            <span>
              <span className="font-medium">{t(`review.policy.${p}`)}</span>
              <span className="block text-xs text-ink-muted">{t(`review.policyHint.${p}`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <ErrorAlert error={set.error} />
      <LiveRegion message={saved} />
      <Button loading={set.isPending} onClick={() => set.mutate(policy, { onSuccess: () => setSaved(t("common.saved")) })}>
        {t("review.policySave")}
      </Button>
    </section>
  );
}
