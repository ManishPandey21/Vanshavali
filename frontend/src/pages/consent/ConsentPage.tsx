import { useId, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLogout, useMe } from "../../api/hooks/auth";
import { useGiveConsent, useNotice } from "../../api/hooks/consent";
import type { NoticeOut, OptionalPurpose } from "../../api/types";
import { BrandMark } from "../../components/layout/BrandMark";
import { LanguageSwitcher } from "../../components/layout/LanguageSwitcher";
import { Button } from "../../components/ui/Button";
import { ErrorAlert, Spinner } from "../../components/ui/feedback";
import { Checkbox, focusFirstInvalid } from "../../components/ui/form";
import { postponeNotice } from "../../lib/noticeLater";

const EMAIL = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/;

/** The notice exactly as the server records it; an address in it can be tapped. */
export function NoticeText({ notice }: { notice: Pick<NoticeOut, "paragraphs" | "language"> }) {
  return (
    <div lang={notice.language} className="max-w-[68ch] space-y-4 text-base leading-relaxed sm:text-lg sm:leading-relaxed">
      {notice.paragraphs.map((p) => (
        <p key={p}>
          {p.split(EMAIL).map((part, i) =>
            i % 2 ? (
              <a key={part} href={`mailto:${part}`} className="font-medium text-kumkum-800 underline">
                {part}
              </a>
            ) : (
              part
            ),
          )}
        </p>
      ))}
    </div>
  );
}

/**
 * The personal-data notice (ADR-0051), shown instead of the family trees to a new account, to one that
 * withdrew, and once to everyone who joined before it. Nothing is ticked beforehand.
 */
export function ConsentPage({ onLater }: { onLater: () => void }) {
  const { i18n } = useTranslation();
  const me = useMe();
  const notice = useNotice(i18n.language);
  const state = me.data?.consent_state ?? "required";
  return (
    <div className="min-h-dvh bg-parchment">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex min-h-16 max-w-3xl flex-wrap items-center justify-between gap-2 px-4 py-2">
          <BrandMark to="/privacy" />
          <LanguageSwitcher />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        {notice.isLoading && <Spinner />}
        <ErrorAlert error={notice.error} />
        {notice.data && <ConsentForm key={notice.data.version} notice={notice.data} state={state} onLater={onLater} />}
      </main>
    </div>
  );
}

function ConsentForm({ notice, state, onLater }: { notice: NoticeOut; state: string; onLater: () => void }) {
  const { t } = useTranslation();
  const give = useGiveConsent();
  const logout = useLogout();
  const navigate = useNavigate();
  const [accept, setAccept] = useState(false);
  const [chosen, setChosen] = useState<OptionalPurpose[]>([]);
  const [missing, setMissing] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!accept) {
      setMissing(true);
      focusFirstInvalid(form.current);
      return;
    }
    give.mutate({ version: notice.version, language: notice.language, accept: true, purposes: chosen });
  };
  const later = () => {
    postponeNotice();
    onLater();
  };
  const signOut = () => logout.mutateAsync().finally(() => navigate("/login", { replace: true }));
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <p className="mb-6 max-w-[68ch] text-base text-ink-muted">{t(`consentPage.lead.${state === "due" || state === "withdrawn" ? state : "required"}`)}</p>
      <h1 lang={notice.language} className="mb-4 font-display text-2xl font-bold sm:text-3xl">
        {notice.title}
      </h1>
      <NoticeText notice={notice} />
      <p className="mt-4">
        <Link to="/privacy" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-base font-medium text-kumkum-800 underline">
          {t("consentPage.policy")}
          <span className="sr-only"> {t("common.opensInNewTab")}</span>
        </Link>
      </p>

      <div className="mt-4 flex items-start gap-3 rounded-xl border-2 border-kumkum-300 bg-white p-4">
        <input
          id={id}
          type="checkbox"
          className="mt-1 size-6 shrink-0 accent-kumkum-700"
          checked={accept}
          aria-invalid={missing && !accept ? true : undefined}
          aria-describedby={missing && !accept ? `${id}-err` : undefined}
          onChange={(e) => setAccept(e.target.checked)}
        />
        <label htmlFor={id} lang={notice.language} className="text-base leading-relaxed font-medium sm:text-lg">
          {notice.accept_label}
        </label>
      </div>
      {missing && !accept && (
        <p id={`${id}-err`} role="alert" className="field-error text-base">
          {t("consentPage.tick")}
        </p>
      )}

      <fieldset className="mt-10">
        <legend className="font-display text-xl font-semibold">{t("consentPage.optional")}</legend>
        <p className="mt-1 mb-4 max-w-[68ch] text-base text-ink-muted">{t("consentPage.optionalHint")}</p>
        <div lang={notice.language} className="divide-y divide-stone-200 border-y border-stone-200">
          {notice.options.map((o) => (
            <div key={o.purpose} className="py-3 [&_label>span]:text-base">
              <Checkbox
                label={<span className="font-semibold">{o.title}</span>}
                hint={o.text}
                checked={chosen.includes(o.purpose)}
                onChange={(on) => setChosen((c) => (on ? [...c, o.purpose] : c.filter((p) => p !== o.purpose)))}
              />
            </div>
          ))}
        </div>
      </fieldset>

      <div className="mt-8 space-y-4">
        <ErrorAlert error={give.error} />
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button type="submit" className="min-h-12!" loading={give.isPending}>
            {t("consentPage.confirm")}
          </Button>
          {state === "due" ? (
            <Button variant="secondary" className="min-h-12!" onClick={later}>
              {t("consentPage.later")}
            </Button>
          ) : (
            <Button variant="secondary" className="min-h-12!" loading={logout.isPending} onClick={() => void signOut()}>
              {t("consentPage.signOut")}
            </Button>
          )}
        </div>
        <p className="max-w-[68ch] text-base text-ink-muted">
          {t("consentPage.refuse")}{" "}
          <Link to="/account#permissions" className="font-medium text-kumkum-800 underline">
            {t("consentPage.refuseLink")}
          </Link>
        </p>
      </div>
    </form>
  );
}
