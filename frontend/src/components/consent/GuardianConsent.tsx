import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Copy, ShieldCheck } from "lucide-react";
import { useAskGuardian, useGiveGuardianConsent, useGuardianStatus } from "../../api/hooks/consent";
import type { GuardianConsentIn, StatementOut } from "../../api/types";
import { formatDay } from "../../lib/dates";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ErrorAlert, LiveRegion } from "../ui/feedback";
import { Checkbox, focusFirstInvalid } from "../ui/form";
import { StatementCheckbox } from "./FamilyConsent";
import { WhatsAppLink } from "./WhatsAppLink";

/** The parent's or guardian's statement and the age tick, the same in the tree and behind a link. */
export function GuardianForm({ onSubmit, pending, error }: { onSubmit: (body: GuardianConsentIn) => void; pending: boolean; error: unknown }) {
  const { t } = useTranslation();
  const [agree, setAgree] = useState(false);
  const [adult, setAdult] = useState(false);
  const [statement, setStatement] = useState<StatementOut | null>(null);
  const [tried, setTried] = useState(false);
  const adultRef = useRef<HTMLDivElement>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!agree) focusFirstInvalid(e.currentTarget as HTMLFormElement);
    else if (!adult) adultRef.current?.querySelector("input")?.focus();
    if (!agree || !adult || !statement) return;
    onSubmit({ version: statement.version, language: statement.language, confirm_guardian: true, confirm_adult: true });
  };
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <StatementCheckbox kind="guardian" checked={agree} onChange={setAgree} onStatement={setStatement} error={tried && !agree ? t("onboarding.consent.required") : null} />
      <div ref={adultRef}>
        <Checkbox
          label={t("claimLink.adult")}
          checked={adult}
          onChange={setAdult}
          hint={tried && !adult ? <span role="alert" className="field-error">{t("guardian.adultRequired")}</span> : undefined}
        />
      </div>
      <ErrorAlert error={error} />
      <Button type="submit" className="min-h-12! w-full" loading={pending}>
        {t("guardian.agree")}
      </Button>
    </form>
  );
}

/** Makes one private link for the child's parent or guardian and offers ways to send it. */
export function AskGuardian({ treeId, personId, name }: { treeId: string; personId: string; name: string }) {
  const { t, i18n } = useTranslation();
  const ask = useAskGuardian(treeId, personId);
  const [copied, setCopied] = useState(false);
  if (!ask.data)
    return (
      <div className="space-y-2">
        <Button variant="secondary" loading={ask.isPending} onClick={() => ask.mutate()} aria-label={t("guardian.askNamed", { name })}>
          {t("guardian.ask")}
        </Button>
        <ErrorAlert error={ask.error} />
      </div>
    );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <WhatsAppLink message={t("guardian.message", { url: ask.data.url })}>{t("claimInvite.whatsapp")}</WhatsAppLink>
        <Button variant="secondary" icon={<Copy className="size-4" aria-hidden />} onClick={() => void navigator.clipboard?.writeText(ask.data.url).then(() => setCopied(true))}>
          {copied ? t("common.copied") : t("claimInvite.copyLink")}
        </Button>
      </div>
      <p className="text-base text-ink-muted">{t("guardian.linkFacts", { date: formatDay(ask.data.expires_at, i18n.language) })}</p>
      <LiveRegion message={copied ? t("common.copied") : t("claimInvite.ready")} />
    </div>
  );
}

/** On a child's profile: whether a parent has agreed, and the way to agree or to ask (ADR-0054 §5). */
export function GuardianCard({ treeId, personId, name }: { treeId: string; personId: string; name: string }) {
  const { t, i18n } = useTranslation();
  const status = useGuardianStatus(treeId, personId, true);
  const give = useGiveGuardianConsent(treeId, personId);
  const [open, setOpen] = useState(false);
  const s = status.data;
  if (!s || s.state === "not_a_child") return null;
  if (!s.may_ask && !s.recorded_parent) return null;
  if (s.state === "given")
    return (
      <p className="mb-5 flex items-start gap-2 text-base text-ink-muted">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-leaf-700" aria-hidden />
        {s.given_by && s.given_at ? t("guardian.givenBy", { name: s.given_by, date: formatDay(s.given_at, i18n.language) }) : t("guardian.given")}
      </p>
    );
  return (
    <section className="card mb-5 space-y-3 border-haldi-300 bg-haldi-100/60 p-4" aria-labelledby="guardian-card">
      <h2 id="guardian-card" className="font-display text-lg font-semibold">
        {t(s.state === "waiting" ? "guardian.waitingTitle" : "guardian.title")}
      </h2>
      <p className="max-w-[68ch] text-base">{t(s.state === "waiting" ? "guardian.waitingBody" : s.state === "asked" ? "guardian.askedBody" : "guardian.body")}</p>
      {s.state !== "waiting" && (
        <div className="flex flex-wrap items-start gap-3">
          <Button onClick={() => setOpen(true)}>{t("guardian.iAm")}</Button>
          {s.may_ask && <AskGuardian treeId={treeId} personId={personId} name={name} />}
        </div>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={t("guardian.dialogTitle", { name })} description={s.recorded_parent ? undefined : t("guardian.adminConfirms")}>
        <GuardianForm pending={give.isPending} error={give.error} onSubmit={(body) => give.mutate(body, { onSuccess: () => setOpen(false) })} />
      </Dialog>
    </section>
  );
}
