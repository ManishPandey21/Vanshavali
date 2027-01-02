import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import { AlertTriangle, CheckCircle2, Copy, Info } from "lucide-react";
import { ApiError } from "../../api/client";
import { useLookUpAccount } from "../../api/hooks/sysadmin";
import type { components } from "../../api/schema";
import { emailProblem } from "../../components/auth/checks";
import { Button } from "../../components/ui/Button";
import { PageHeader } from "../../components/ui/feedback";
import { Field, TextInput, focusFirstInvalid } from "../../components/ui/form";
import { SUPPORTED_LANGUAGES } from "../../i18n";
import { AdminError } from "./AdminShell";
import { useNumbers } from "./parts";

type Account = components["schemas"]["AccountOut"];

/** A state is told by its words and its icon, never by colour alone. */
function State({ good, children }: { good: boolean; children: ReactNode }) {
  const Icon = good ? CheckCircle2 : AlertTriangle;
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium ${good ? "text-leaf-700" : "text-haldi-700"}`}>
      <Icon className="size-5 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

function Facts({ title, rows }: { title: string; rows: [string, ReactNode][] }) {
  return (
    <section className="mt-8">
      <h3 className="mb-3 font-display text-xl font-semibold">{title}</h3>
      <dl className="max-w-3xl divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white px-4">
        {rows.map(([name, value]) => (
          <div key={name} className="py-2.5 sm:grid sm:grid-cols-[14rem_1fr] sm:gap-4">
            <dt className="text-ink-muted">{name}</dt>
            <dd className="[overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function AccountFacts({ account: a }: { account: Account }) {
  const { t } = useTranslation();
  const { day } = useNumbers();
  const [copied, setCopied] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const why = t(`sysadmin.accounts.reason.${a.reason}`);
  const ways = (["password", "google", "phone"] as const).filter((w) => a[w]).map((w) => t(`sysadmin.accounts.${w}`));
  const clear = a.reason === "none";
  const language = SUPPORTED_LANGUAGES.find((l) => a.language.startsWith(l.code));
  return (
    <div className="mt-8">
      {/* not the page's main heading: that one becomes the title kept in the browser's history */}
      <h2 ref={heading} tabIndex={-1} className="font-display text-2xl font-semibold [overflow-wrap:anywhere]">
        {a.email}
      </h2>
      <div className={`mt-4 flex max-w-3xl gap-3 rounded-xl border p-5 ${clear ? "border-stone-200 bg-white" : "border-haldi-300 bg-haldi-50"}`}>
        {clear ? <Info className="mt-1 size-5 shrink-0" aria-hidden /> : <AlertTriangle className="mt-1 size-5 shrink-0 text-haldi-700" aria-hidden />}
        <div>
          <h3 className="font-display text-xl font-semibold">{t("sysadmin.accounts.why")}</h3>
          <p className="mt-1">{why}</p>
          <Button variant="secondary" className="mt-3" icon={<Copy className="size-4" aria-hidden />} onClick={() => void navigator.clipboard?.writeText(why).then(() => setCopied(true))}>
            <span aria-live="polite">{t(copied ? "sysadmin.accounts.copied" : "sysadmin.accounts.copy")}</span>
          </Button>
        </div>
      </div>
      <Facts
        title={t("sysadmin.accounts.signIn")}
        rows={[
          [t("sysadmin.accounts.account"), <State key="a" good={a.active}>{t(a.active ? "sysadmin.accounts.active" : "sysadmin.accounts.switchedOff")}</State>],
          [t("sysadmin.accounts.email2"), <State key="e" good={a.email_confirmed}>{t(a.email_confirmed ? "sysadmin.accounts.confirmed" : "sysadmin.accounts.unconfirmed")}</State>],
          [t("sysadmin.accounts.ways"), ways.join(", ") || t("sysadmin.accounts.noWay")],
          [t("sysadmin.accounts.twoStep"), t(a.two_step ? "sysadmin.accounts.on" : "sysadmin.accounts.off")],
          [t("sysadmin.accounts.lastSeen"), a.last_seen_on ? day(a.last_seen_on) : t("sysadmin.accounts.never")],
          [t("sysadmin.accounts.devices"), a.open_sessions],
        ]}
      />
      <Facts
        title={t("sysadmin.accounts.account")}
        rows={[
          [t("sysadmin.accounts.joined"), day(a.joined_on)],
          [t("sysadmin.accounts.language"), language ? <span lang={language.code}>{language.label}</span> : a.language],
          [t("sysadmin.accounts.consent"), t(`sysadmin.accounts.consentState.${a.consent}`, { date: a.consent_on ? day(a.consent_on) : "", version: a.consent_version ?? "" })],
          [
            t("sysadmin.accounts.families"),
            <>
              {a.families} {a.families > 0 && <span className="text-ink-muted">{t("sysadmin.accounts.which")}</span>}
            </>,
          ],
        ]}
      />
    </div>
  );
}

/** One person's account, opened only by typing their whole email address (ADR-0057 §6). */
export function AccountsPage() {
  const { t } = useTranslation();
  const look = useLookUpAccount();
  const form = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState("");
  const [wrong, setWrong] = useState(false);
  const missing = look.error instanceof ApiError && look.error.code === "account_not_found";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const bad = !!emailProblem(email);
    setWrong(bad);
    if (bad) {
      look.reset();
      focusFirstInvalid(form.current);
    } else look.mutate(email.trim());
  };
  if (look.error instanceof ApiError && look.error.code === "admin_mfa_required") return <AdminError error={look.error} />;
  return (
    <>
      <PageHeader title={t("sysadmin.accounts.title")} subtitle={t("sysadmin.accounts.intro")} />
      <form ref={form} noValidate onSubmit={submit} className="flex flex-wrap items-start gap-3">
        <Field label={t("sysadmin.accounts.email")} error={wrong ? t("sysadmin.accounts.wrong") : null} className="w-full sm:max-w-sm sm:flex-1">
          {(p) => <TextInput {...p} type="email" autoComplete="off" spellCheck={false} maxLength={320} value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Button type="submit" loading={look.isPending} className="max-sm:w-full sm:mt-7">
          {t("sysadmin.accounts.find")}
        </Button>
      </form>
      <p className="mt-3 text-sm text-ink-muted">
        <Trans i18nKey="sysadmin.accounts.recorded" components={{ l: <Link to="/admin/activity" className="text-kumkum-800 underline underline-offset-3" /> }} />
      </p>
      {missing ? (
        <div role="alert" className="mt-6 max-w-3xl rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="font-display text-xl font-semibold">{t("sysadmin.accounts.none")}</h2>
          <p className="mt-1">{t("sysadmin.accounts.noneHint")}</p>
        </div>
      ) : look.error ? (
        <div className="mt-6 max-w-3xl">
          <AdminError error={look.error} />
        </div>
      ) : (
        look.data && <AccountFacts key={look.submittedAt} account={look.data} />
      )}
    </>
  );
}
