import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Copy, Mail, MessageCircle, Send, X } from "lucide-react";
import type { InvitationOut, PersonSummary, Role } from "../../api/types";
import { useBranches } from "../../api/hooks/family";
import { useNotJoined, useRenewInvitation } from "../../api/hooks/home";
import { useCreateInvitation, useInvitations, useRevokeInvitation } from "../../api/hooks/trees";
import { formatDay } from "../../lib/dates";
import { Perm } from "../../lib/permissions";
import { useTreeCtx } from "../../lib/tree-context";
import { ClaimInviteDialog } from "../../components/consent/ClaimInviteShare";
import { PersonAvatar } from "../../components/person/PersonAvatar";
import { AccessPicker, accessLevel } from "../../components/tree/AccessPicker";
import { Badge, type Tone } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { EmptyState, ErrorAlert, LiveRegion, PageHeader, Spinner } from "../../components/ui/feedback";
import { Field, Select, TextInput } from "../../components/ui/form";

/**
 * Bring the family in (UX audit C1): the living relatives who have not joined, each with a WhatsApp
 * button, then invitations by email for anyone who is not in the tree.
 */
export function InvitePage() {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const byLink = can(Perm.PERSON_WRITE);
  const byEmail = can(Perm.MEMBERS_MANAGE);
  if (!byLink && !byEmail) return <Navigate to={`/t/${treeId}/admin/members`} replace />;
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader title={t("inviteFamily.title")} subtitle={t("inviteFamily.subtitle")} />
      {byLink && <NotJoinedList />}
      {byEmail && <EmailInvitations />}
    </div>
  );
}

function NotJoinedList() {
  const { t, i18n } = useTranslation();
  const { treeId, isAdmin } = useTreeCtx();
  const list = useNotJoined(treeId, true);
  const [inviting, setInviting] = useState<PersonSummary | null>(null);
  const [all, setAll] = useState(false);
  const people = list.data ?? [];
  return (
    <section aria-labelledby="not-joined">
      <h2 id="not-joined" className="font-display text-xl font-semibold">
        {t("inviteFamily.notJoined")}
      </h2>
      <p className="mt-1 mb-3 text-base text-ink-muted">{t("inviteFamily.notJoinedHint")}</p>
      {list.isLoading && <Spinner />}
      <ErrorAlert error={list.error} />
      {list.data && people.length === 0 && (
        <EmptyState title={t("inviteFamily.everyoneJoined")} action={<Link className="text-base text-kumkum-800 underline" to={`/t/${treeId}/people/new`}>{t("people.add")}</Link>}>
          {t("inviteFamily.everyoneJoinedHint")}
        </EmptyState>
      )}
      {people.length > 0 && (
        <ul className="card divide-y divide-stone-100">
          {(all ? people : people.slice(0, 8)).map(({ person, invited_until }) => (
            <li key={person.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <PersonAvatar name={person.display_name} sex={person.sex_at_birth} photoId={person.portrait_document_id} />
              <div className="min-w-0 flex-1 basis-40">
                <Link to={`/t/${treeId}/people/${person.id}`} className="flex min-h-11 items-center text-base leading-snug font-semibold hover:underline">
                  {person.display_name}
                </Link>
                {invited_until && <p className="text-sm text-ink-muted">{t("inviteFamily.linkSent", { date: formatDay(invited_until, i18n.language) })}</p>}
              </div>
              <Button variant={invited_until ? "secondary" : "primary"} icon={<MessageCircle className="size-5" aria-hidden />} onClick={() => setInviting(person)} aria-label={t("inviteFamily.inviteNamed", { name: person.display_name })}>
                {invited_until ? t("inviteFamily.inviteAgain") : t("inviteFamily.invite")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {!all && people.length > 8 && (
        <Button variant="ghost" className="mt-2" onClick={() => setAll(true)}>
          {t("inviteFamily.showAll", { count: people.length })}
        </Button>
      )}
      {inviting && (
        <ClaimInviteDialog treeId={treeId} personId={inviting.id} personName={inviting.display_name} canOfferContributor={isAdmin} onClose={() => { setInviting(null); void list.refetch(); }} />
      )}
    </section>
  );
}

const state = (i: InvitationOut): "accepted" | "revoked" | "expired" | "pending" =>
  i.accepted_at ? "accepted" : i.revoked_at ? "revoked" : new Date(i.expires_at) < new Date() ? "expired" : "pending";
const TONE: Record<ReturnType<typeof state>, Tone> = { accepted: "green", revoked: "stone", expired: "red", pending: "saffron" };

function EmailInvitations() {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const invites = useInvitations(treeId);
  const create = useCreateInvitation(treeId);
  const revoke = useRevokeInvitation(treeId);
  const renew = useRenewInvitation(treeId);
  const branches = useBranches(treeId);
  const [email, setEmail] = useState("");
  const [roles, setRoles] = useState<Role[]>(["VIEWER"]);
  const [branch, setBranch] = useState("");
  const [sent, setSent] = useState<InvitationOut | null>(null);
  const [link, setLink] = useState<{ id: string; url: string; copied: boolean } | null>(null);
  const [said, setSaid] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !roles.length) return;
    create.mutate({ email: email.trim(), roles, branch_id: branch || null, send_email: true }, { onSuccess: (inv) => { setSent(inv); setEmail(""); } });
  };
  const copy = async (id: string, url: string) => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
      setSaid(t("common.copied"));
    } catch {
      // the browser refused: the link is shown to be copied by hand
    }
    setLink({ id, url, copied });
  };
  const shown = [...(invites.data ?? [])].sort((a, b) => Number(state(b) === "pending") - Number(state(a) === "pending"));
  return (
    <>
      <section aria-labelledby="by-email">
        <h2 id="by-email" className="font-display text-xl font-semibold">
          {t("inviteFamily.byEmail")}
        </h2>
        <p className="mt-1 mb-3 text-base text-ink-muted">{t("inviteFamily.byEmailHint")}</p>
        <form onSubmit={submit} className="card space-y-4 p-4" noValidate>
          <Field label={t("auth.email")} required>
            {(p) => <TextInput {...p} type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          <AccessPicker value={roles} onChange={setRoles} legend={t("access.legend")} />
          {!!branches.data?.length && (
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
          )}
          <ErrorAlert error={create.error} />
          <Button type="submit" icon={<Mail className="size-5" aria-hidden />} loading={create.isPending} disabled={!email.trim() || !roles.length}>
            {t("inviteFamily.sendEmail")}
          </Button>
          {sent?.invite_url && (
            <div role="status" className="rounded-xl border border-leaf-700/30 bg-leaf-50 p-3 text-base">
              <p className="font-semibold text-leaf-700">{t("inviteFamily.emailSent", { email: sent.email })}</p>
              <p className="mt-1 text-sm">{t("inviteFamily.emailSentHint")}</p>
              <LinkBox url={sent.invite_url} copied={link?.id === sent.id && link.copied} onCopy={() => void copy(sent.id, sent.invite_url!)} />
            </div>
          )}
        </form>
      </section>
      <section aria-labelledby="inv-list">
        <h2 id="inv-list" className="mb-3 font-display text-xl font-semibold">
          {t("inviteFamily.sentList")}
        </h2>
        {invites.isLoading && <Spinner />}
        <ErrorAlert error={invites.error || revoke.error || renew.error} />
        {invites.data?.length === 0 && <p className="text-base text-ink-muted">{t("invitations.none")}</p>}
        {shown.length > 0 && (
          <ul className="card divide-y divide-stone-100">
            {shown.map((i) => {
              const s = state(i);
              const level = accessLevel(i.roles);
              const open = s === "pending" || s === "expired";
              const busy = renew.isPending && renew.variables?.id === i.id;
              return (
                <li key={i.id} className="space-y-2 px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-base font-medium break-all">{i.email}</p>
                      <p className="text-sm text-ink-muted">
                        {level ? t(`access.${level}`) : i.roles.map((r) => t(`enum.role.${r}`)).join(", ")}
                        {s === "pending" && ` · ${t("inviteFamily.worksUntil", { date: formatDay(i.expires_at, i18n.language) })}`}
                      </p>
                    </div>
                    <Badge tone={TONE[s]}>{t(`invitations.${s}`)}</Badge>
                  </div>
                  {open && (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" icon={<Send className="size-4" aria-hidden />} loading={busy && renew.variables?.sendEmail} onClick={() => renew.mutate({ id: i.id, sendEmail: true }, { onSuccess: () => setSaid(t("inviteFamily.resent", { email: i.email })) })} aria-label={t("inviteFamily.resendNamed", { email: i.email })}>
                        {t("inviteFamily.resend")}
                      </Button>
                      <Button size="sm" variant="secondary" icon={<Copy className="size-4" aria-hidden />} loading={busy && !renew.variables?.sendEmail} onClick={() => renew.mutate({ id: i.id, sendEmail: false }, { onSuccess: (r) => void (r.invite_url && copy(i.id, r.invite_url)) })} aria-label={t("inviteFamily.newLinkNamed", { email: i.email })}>
                        {t("claimInvite.copyLink")}
                      </Button>
                      {s === "pending" && (
                        <Button size="sm" variant="ghost" icon={<X className="size-4" aria-hidden />} loading={revoke.isPending && revoke.variables === i.id} onClick={() => revoke.mutate(i.id)} aria-label={t("inviteFamily.cancelNamed", { email: i.email })}>
                          {t("common.cancel")}
                        </Button>
                      )}
                    </div>
                  )}
                  {link?.id === i.id && sent?.id !== i.id && (
                    <>
                      <p className="text-sm text-ink-muted">{t("inviteFamily.newLinkNote")}</p>
                      <LinkBox url={link.url} copied={link.copied} onCopy={() => void copy(i.id, link.url)} />
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {said && <p className="mt-2 text-base font-medium text-leaf-700" aria-hidden>{said}</p>}
        <LiveRegion message={said} />
      </section>
    </>
  );
}

function LinkBox({ url, copied, onCopy }: { url: string; copied: boolean; onCopy: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <input readOnly aria-label={t("invitations.link")} className="input flex-1 basis-48" value={url} onFocus={(e) => e.target.select()} />
      <Button variant="secondary" icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} onClick={onCopy}>
        {copied ? t("common.copied") : t("claimInvite.copyLink")}
      </Button>
    </div>
  );
}
