import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CheckCircle2, Trash2, UserX } from "lucide-react";
import { ApiError } from "../../api/client";
import { useMe } from "../../api/hooks/auth";
import { useAcceptGuardianLink, useGuardianLink } from "../../api/hooks/consent";
import { useDeclineClaimInvite, useLinkState, useRequestRemoval } from "../../api/hooks/onboarding";
import type { GuardianPreview } from "../../api/types";
import { InvitedLanding } from "../../components/auth/InvitedLanding";
import { GuardianForm } from "../../components/consent/GuardianConsent";
import { Button, ButtonLink } from "../../components/ui/Button";
import { ConfirmDialog } from "../../components/ui/Dialog";
import { ErrorAlert, LiveRegion, Spinner } from "../../components/ui/feedback";
import { AuthFrame } from "../auth/AuthPages";
import { tokenFromHash } from "../onboarding/ClaimInvitePage";

/** Where a child's parent or guardian answers a private link: agree, ask for removal, or "not my child". */
export function GuardianPage() {
  const { t } = useTranslation();
  const token = tokenFromHash(useLocation().hash);
  const me = useMe();
  const link = useLinkState("profile", token, !me.isLoading && !me.data);
  const preview = useGuardianLink(token, !!me.data);
  const decline = useDeclineClaimInvite(token);
  const removal = useRequestRemoval(token);
  const accept = useAcceptGuardianLink(token);
  const [asking, setAsking] = useState<"decline" | "remove" | null>(null);

  if (me.isLoading || (!me.data && link.isLoading)) return <Spinner />;
  if (!token) return <Frame><ErrorAlert error={new Error(t("claimLink.badLink"))} /></Frame>;
  if (!me.data)
    return (
      <Frame>
        <InvitedLanding next={`/guardian#${token}`} state={link.state} />
      </Frame>
    );
  if (decline.isSuccess) return <Frame><Done message={t("guardian.declined")} /></Frame>;
  if (removal.isSuccess) return <Frame><Done message={t("guardian.removalAsked")} /></Frame>;
  if (accept.isSuccess) return <Frame><Done message={t("guardian.sent")} account /></Frame>;

  const err = preview.error;
  const gone = err instanceof ApiError && (err.status === 410 || err.status === 404) ? new Error(t(err.code === "invite_used" ? "claimLink.used" : err.code === "invite_expired" ? "claimLink.expired" : "claimLink.badLink")) : err;
  const p = preview.data;
  if (p?.state === "used") return <Frame><Done message={t(p.claim_kind === "removal" ? "guardian.removalAsked" : "guardian.sent")} account /></Frame>;
  return (
    <Frame>
      {preview.isLoading && <Spinner />}
      <ErrorAlert error={gone} />
      {p && (
        <>
          <Intro p={p} />
          <GuardianForm pending={accept.isPending} error={accept.error} onSubmit={(body) => accept.mutate(body)} />
          <section className="mt-6 border-t border-stone-200 pt-4" aria-labelledby="guardian-no">
            <h2 id="guardian-no" className="text-base font-semibold">
              {t("guardian.noTitle")}
            </h2>
            <div className="mt-2 flex flex-col gap-2">
              <Button variant="secondary" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setAsking("remove")}>
                {t("guardian.remove")}
              </Button>
              <Button variant="secondary" icon={<UserX className="size-4" aria-hidden />} onClick={() => setAsking("decline")}>
                {t("guardian.notMine")}
              </Button>
            </div>
          </section>
          <ConfirmDialog open={asking === "decline"} onClose={() => setAsking(null)} title={t("guardian.notMineTitle")} body={t("guardian.notMineBody")} confirmLabel={t("claimLink.notMeConfirm")} loading={decline.isPending} onConfirm={() => decline.mutate()}>
            <ErrorAlert error={decline.error} />
          </ConfirmDialog>
          <ConfirmDialog open={asking === "remove"} onClose={() => setAsking(null)} title={t("guardian.removeTitle", { name: p.child_name })} body={t("guardian.removeBody")} confirmLabel={t("guardian.removeConfirm")} danger loading={removal.isPending} onConfirm={() => removal.mutate({ confirm_is_me: true, message: null })}>
            <ErrorAlert error={removal.error} />
          </ConfirmDialog>
        </>
      )}
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  return <AuthFrame title={t("guardian.pageTitle")}>{children}</AuthFrame>;
}

function Intro({ p }: { p: GuardianPreview }) {
  const { t } = useTranslation();
  return (
    <div className="mb-4 space-y-3 text-base">
      <p>{p.invited_by ? t("guardian.askedBy", { inviter: p.invited_by, child: p.child_name, tree: p.tree_name }) : t("guardian.askedAnon", { child: p.child_name, tree: p.tree_name })}</p>
      <p className="text-ink-muted">{t("guardian.whatHappens")}</p>
    </div>
  );
}

function Done({ message, account }: { message: string; account?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 text-base">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-leaf-700" aria-hidden />
        {message}
      </p>
      <LiveRegion message={message} />
      <ButtonLink to={account ? "/account#permissions" : "/"} variant="secondary" className="w-full">
        {t(account ? "guardian.seePermissions" : "claimLink.home")}
      </ButtonLink>
    </div>
  );
}
