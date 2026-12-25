import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CheckCircle2, ChevronDown, ShieldCheck, Trash2, UserCheck, UserX } from "lucide-react";
import { useMe } from "../../api/hooks/auth";
import { useAcceptClaimInvite, useClaimInvitePreview, useDeclineClaimInvite, useLinkState, useRequestRemoval } from "../../api/hooks/onboarding";
import { ApiError } from "../../api/client";
import type { ClaimKind, StatementOut } from "../../api/types";
import { StatementCheckbox } from "../../components/consent/FamilyConsent";
import { Button, ButtonLink } from "../../components/ui/Button";
import { ConfirmDialog, Dialog } from "../../components/ui/Dialog";
import { ErrorAlert, LiveRegion, Spinner } from "../../components/ui/feedback";
import { Checkbox, Field, TextArea, focusFirstInvalid } from "../../components/ui/form";
import { InvitedLanding } from "../../components/auth/InvitedLanding";
import { AuthFrame } from "../auth/AuthPages";

/** The token travels in the URL fragment, which browsers never send to any server (ADR-0011). */
export function tokenFromHash(hash: string): string {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  return /^[A-Za-z0-9_-]{16,200}$/.test(raw) ? raw : "";
}

/** Landing page for a claim link shared over WhatsApp: notice, the relative's own consent, then a claim for admin review. */
export function ClaimInvitePage() {
  const { t } = useTranslation();
  const location = useLocation();
  const token = tokenFromHash(location.hash);
  const me = useMe();
  const preview = useClaimInvitePreview(token, !!me.data);
  const decline = useDeclineClaimInvite(token);
  const link = useLinkState("profile", token, !me.isLoading && !me.data);

  if (me.isLoading) return <Spinner />;
  if (!token) {
    return (
      <AuthFrame title={t("join.link.title")}>
        <ErrorAlert error={new Error(t("claimLink.badLink"))} />
      </AuthFrame>
    );
  }
  if (!me.data) {
    if (link.isLoading) return <Spinner />;
    return (
      <AuthFrame title={t(link.state === "valid" ? "join.invited.title" : "join.link.title")}>
        {/* the fragment is kept across sign-in and sign-up, so the link still works afterwards */}
        <InvitedLanding next={`/claim#${token}`} state={link.state} />
      </AuthFrame>
    );
  }

  if (decline.isSuccess) {
    return (
      <AuthFrame title={t("claimLink.title")}>
        <Outcome message={t("claimLink.declined")} />
      </AuthFrame>
    );
  }

  const err = preview.error;
  const gone =
    err instanceof ApiError && (err.code === "invite_used" || err.code === "invite_expired" || err.status === 404)
      ? new Error(err.code === "invite_used" ? t("claimLink.used") : err.code === "invite_expired" ? t("claimLink.expired") : t("claimLink.badLink"))
      : err;

  return (
    <AuthFrame title={t("claimLink.title")}>
      {preview.isLoading && <Spinner />}
      <ErrorAlert error={gone} />
      {preview.data &&
        (preview.data.state === "used" ? (
          <Submitted kind={preview.data.claim_kind ?? "claim"} />
        ) : (
          <>
            <ClaimForm token={token} tree={preview.data.tree_name} person={preview.data.person_name} inviter={preview.data.invited_by} />
            <NotMe token={token} person={preview.data.person_name} decline={decline} />
          </>
        ))}
    </AuthFrame>
  );
}

function Submitted({ kind }: { kind: ClaimKind }) {
  const { t } = useTranslation();
  return <Outcome message={kind === "removal" ? t("claimLink.removalRequested") : t("claimLink.submitted")} />;
}

function Outcome({ message }: { message: string }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 text-base">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-leaf-700" aria-hidden />
        {message}
      </p>
      <LiveRegion message={message} />
      <ButtonLink to="/" variant="secondary" className="w-full">
        {t("claimLink.home")}
      </ButtonLink>
    </div>
  );
}

function ClaimForm({ token, tree, person, inviter }: { token: string; tree: string; person: string; inviter: string | null | undefined }) {
  const { t } = useTranslation();
  const accept = useAcceptClaimInvite(token);
  const [consent, setConsent] = useState(false);
  const [statement, setStatement] = useState<StatementOut | null>(null);
  const [adult, setAdult] = useState(false);
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const adultRef = useRef<HTMLDivElement>(null);

  if (accept.isSuccess) return <Submitted kind="claim" />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!consent) focusFirstInvalid(e.currentTarget as HTMLFormElement);
    else if (!adult) adultRef.current?.querySelector("input")?.focus();
    if (!consent || !adult || !statement) return;
    accept.mutate({ consent_version: statement.version, language: statement.language, confirm_adult: true, message: message.trim() || null });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="text-base">{inviter ? t("claimLink.invitedBy", { inviter, person, tree }) : t("claimLink.invited", { person, tree })}</p>
      {/* what the consent below does not say; privacy and erasure stand in the consent itself */}
      <ul className="space-y-2 text-base">
        {(
          [
            [UserCheck, "noticeReview"],
            [ShieldCheck, "noticeControl"],
          ] as const
        ).map(([Icon, key]) => (
          <li key={key} className="flex gap-3">
            <Icon className="mt-1 size-5 shrink-0 text-kumkum-700" aria-hidden />
            <span>{t(`claimLink.${key}`)}</span>
          </li>
        ))}
      </ul>
      <StatementCheckbox kind="profile_claim" checked={consent} onChange={setConsent} onStatement={setStatement} error={submitted && !consent ? t("onboarding.consent.required") : null} />
      <div ref={adultRef}>
        <Checkbox
          label={t("claimLink.adult")}
          hint={submitted && !adult ? <span role="alert" className="field-error">{t("claimLink.adultRequired")}</span> : undefined}
          checked={adult}
          onChange={setAdult}
        />
      </div>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer items-center text-base font-medium text-kumkum-800">
          {t("join.addMessage")}
          <ChevronDown className="ml-auto size-5 group-open:rotate-180" aria-hidden />
        </summary>
        <div className="pb-3">
          <Field label={t("claim.message")} hint={t("claim.messageHint")}>
            {(p) => <TextArea {...p} value={message} maxLength={2000} onChange={(e) => setMessage(e.target.value)} />}
          </Field>
        </div>
      </details>
      <ErrorAlert error={accept.error} />
      <Button type="submit" className="w-full min-h-12!" loading={accept.isPending}>
        {t("claimLink.submit")}
      </Button>
    </form>
  );
}

/**
 * "This isn't me" cancels the link; "this is me, remove me" hides the profile and asks an admin to
 * erase it. Neither needs consent or an age check: they only ever reduce what is stored or shown.
 */
function NotMe({ token, person, decline }: { token: string; person: string; decline: ReturnType<typeof useDeclineClaimInvite> }) {
  const { t } = useTranslation();
  const removal = useRequestRemoval(token);
  const [open, setOpen] = useState<"decline" | "remove" | null>(null);
  const [isMe, setIsMe] = useState(false);
  const [message, setMessage] = useState("");
  const [tried, setTried] = useState(false);

  if (removal.isSuccess) return null; // the preview refetches and shows the outcome

  const remove = () => {
    setTried(true);
    if (!isMe) return;
    removal.mutate({ confirm_is_me: true, message: message.trim() || null });
  };

  return (
    <section className="mt-6 border-t border-stone-200 pt-4" aria-labelledby="not-me-title">
      <h2 id="not-me-title" className="text-base font-semibold">
        {t("claimLink.notMeTitle")}
      </h2>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <Button variant="secondary" icon={<UserX className="size-4" aria-hidden />} onClick={() => setOpen("decline")}>
          {t("claimLink.notMe")}
        </Button>
        <Button variant="secondary" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setOpen("remove")}>
          {t("claimLink.removeMe")}
        </Button>
      </div>
      <p className="hint mt-2">
        {t("claimLink.orLeave")}{" "}
        <Link to="/" className="underline">
          {t("claimLink.leave")}
        </Link>
      </p>

      <ConfirmDialog
        open={open === "decline"}
        onClose={() => setOpen(null)}
        onConfirm={() => decline.mutate()}
        loading={decline.isPending}
        title={t("claimLink.notMeConfirmTitle", { person })}
        body={t("claimLink.notMeConfirmBody")}
        confirmLabel={t("claimLink.notMeConfirm")}
      >
        <ErrorAlert error={decline.error} />
      </ConfirmDialog>

      <Dialog
        open={open === "remove"}
        onClose={() => setOpen(null)}
        title={t("claimLink.removeTitle")}
        description={t("claimLink.removeBody")}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="danger" loading={removal.isPending} onClick={remove}>
              {t("claimLink.removeConfirm")}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Checkbox label={t("claimLink.removeIsMe", { person })} checked={isMe} onChange={setIsMe} />
          {tried && !isMe && <p className="field-error">{t("claimLink.removeIsMeRequired")}</p>}
          <Field label={t("claimLink.removeMessage")} hint={t("claimLink.removeMessageHint")}>
            {(p) => <TextArea {...p} value={message} maxLength={2000} onChange={(e) => setMessage(e.target.value)} />}
          </Field>
          <ErrorAlert error={removal.error} />
        </div>
      </Dialog>
    </section>
  );
}
