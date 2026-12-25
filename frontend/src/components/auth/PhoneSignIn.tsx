import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Smartphone } from "lucide-react";
import { authKeys, useAuthProviders, useStartPhoneSignIn, useVerifyPhoneSignIn } from "../../api/hooks/auth";
import type { components } from "../../api/schema";
import { ApiError } from "../../api/client";
import { normalizeLanguage } from "../../i18n";
import { Button } from "../ui/Button";
import { ErrorAlert } from "../ui/feedback";
import { Field, TextInput, focusFirstInvalid } from "../ui/form";
import { focusAfterFailure, phoneProblem } from "./checks";
import { BIG_BUTTON, BIG_INPUT, BIG_LINK, CodeField, PhoneNumberField, ResendCode, cleanCode, readable } from "./PhoneFields";
import type { TreeDraft } from "../../lib/treeDraft";
import { codeOf, usePhoneError } from "./phoneErrors";

type Answers = Omit<components["schemas"]["PhoneSignInIn"], "challenge" | "code" | "language">;
type Step = "closed" | "number" | "code" | "name" | "mfa" | "recheck" | "recheckEmail" | "newOwner";
interface Sent {
  phone: string;
  challenge: string;
  resendAt: number;
}

/** Errors about the number itself: the reader is put back on it. */
const NUMBER_WRONG = new Set(["phone_invalid", "phone_country_unsupported"]);

/** Errors that mean this code is finished: only a new one helps, so go back to the code step. */
const CODE_IS_OVER = new Set(["phone_code_expired", "phone_code_attempts", "phone_code_invalid"]);

/**
 * Sign in or register with a mobile number and a one-time code (ADR-0043), shown only when the
 * server can send codes. Both modes run the same flow, because the server says whether a number has
 * an account only after its code; `register` asks the name first, `login` only when it is needed.
 */
export function PhoneSignIn({
  next,
  mode,
  draft = null,
  onOpenChange,
  onSignedIn,
}: {
  next: string;
  mode: "login" | "register";
  /** The family sketched on the home page before registering, if any. */
  draft?: TreeDraft | null;
  /** Lets the page put its email form away while the phone steps are open. */
  onOpenChange?: (open: boolean) => void;
  /** Called before the signed-in user is stored, for a page that redirects as soon as there is one. */
  onSignedIn?: () => void;
}) {
  const { t, i18n: inst } = useTranslation();
  const providers = useAuthProviders();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const start = useStartPhoneSignIn();
  const verify = useVerifyPhoneSignIn();
  const phoneError = usePhoneError();
  const [step, setStep] = useState<Step>("closed");
  const [name, setName] = useState(() => draft?.self.trim() ?? "");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [mfa, setMfa] = useState("");
  const [accountName, setAccountName] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);
  // answers already given for this code, sent again with each further one
  const [given, setGiven] = useState<Answers>({});
  // the button was pressed on this step, so what is missing is said at its field
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const open = step !== "closed";
  useEffect(() => onOpenChange?.(open), [open, onOpenChange]);

  if (!providers.data?.phone) return null;
  const language = normalizeLanguage(inst.language);

  const go = (to: Step) => {
    start.reset();
    verify.reset();
    setTried(false);
    setStep(to);
  };
  const toNumber = () => {
    setCode("");
    setGiven({});
    go("number");
  };
  const sendCode = () => {
    verify.reset();
    start.mutate(
      { phone: phone.trim(), language },
      {
        onSuccess: (r) => {
          setSent({ phone: phone.trim(), challenge: r.challenge, resendAt: Date.now() + r.resend_after_seconds * 1000 });
          setCode("");
          setGiven({});
          setTried(false);
          setStep("code");
        },
        onError: (e) => focusAfterFailure(form.current, NUMBER_WRONG.has(codeOf(e) ?? "") ? 'input[type="tel"]' : undefined),
      },
    );
  };
  const answer = (more: Answers) => {
    if (!sent) return;
    const answers: Answers = { ...(mode === "register" && name.trim() ? { display_name: name.trim() } : {}), ...(draft ? { from_draft: true } : {}), ...given, ...more };
    setGiven(answers);
    verify.mutate(
      { challenge: sent.challenge, code: cleanCode(code), language, ...answers },
      {
        onSuccess: (user) => {
          onSignedIn?.();
          qc.clear();
          qc.setQueryData(authKeys.me, user);
          // the language chosen on this device stays; LanguageSync saves it to the account
          navigate(next, { replace: true });
        },
        onError: (e) => {
          const c = codeOf(e);
          setTried(false);
          // a step that opens focuses its own first field; on the same step, go back to the answer
          focusAfterFailure(form.current, "input:not([type=hidden])");
          if (c === "phone_name_required") setStep(answers.new_owner ? "newOwner" : "name");
          else if (c === "mfa_required") setStep("mfa");
          else if (c === "phone_recheck_required") {
            const hasEmail = ((e as ApiError).details as { has_email?: boolean } | null)?.has_email;
            setStep(hasEmail ? "recheckEmail" : "recheck");
          } else if (c && CODE_IS_OVER.has(c)) setStep("code");
        },
      },
    );
  };
  const asksName = (step === "number" && mode === "register") || step === "name" || step === "newOwner";
  const wrong = {
    name: asksName && !name.trim() ? "nameMissing" : null,
    phone: step === "number" ? phoneProblem(phone) : null,
    code: step === "code" && cleanCode(code).length < 6 ? "codeShort" : null,
    mfa: step === "mfa" && cleanCode(mfa).length < 6 ? "codeShort" : null,
    accountName: step === "recheck" && !accountName.trim() ? "accountNameMissing" : null,
  };
  const say = (k: keyof typeof wrong) => (tried && wrong[k] ? t(`join.err.${wrong[k]}`) : null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (Object.values(wrong).some(Boolean)) {
      start.reset();
      verify.reset();
      focusFirstInvalid(form.current);
      return;
    }
    if (step === "number") {
      // back and forth with the same number: the code already sent still works
      if (sent && sent.phone === phone.trim() && Date.now() < sent.resendAt) go("code");
      else sendCode();
    } else if (step === "code") answer({});
    else if (step === "name") answer({ display_name: name.trim() });
    else if (step === "newOwner") answer({ display_name: name.trim(), new_owner: true });
    else if (step === "mfa") answer({ mfa_code: cleanCode(mfa) });
    else if (step === "recheck") answer({ account_name: accountName.trim() });
  };

  const divider = !providers.data.google && (
    <div className="mb-4 flex items-center gap-3 text-sm text-ink-muted" aria-hidden>
      <span className="h-px flex-1 bg-stone-200" />
      {t("auth.orDivider")}
      <span className="h-px flex-1 bg-stone-200" />
    </div>
  );
  if (step === "closed") {
    return (
      <div className="mt-4">
        {divider}
        <Button variant="secondary" className={`w-full ${BIG_BUTTON}`} icon={<Smartphone className="size-5" aria-hidden />} onClick={() => go("number")}>
          {t("phoneAuth.open")}
        </Button>
      </div>
    );
  }

  // these only ask for more; the step they lead to says so
  const asksMore = new Set(["phone_name_required", "mfa_required", "phone_recheck_required"]);
  const error = start.error ?? (asksMore.has(codeOf(verify.error) ?? "") ? null : verify.error);
  const nameField = (label: string, value: string, onChange: (v: string) => void, autoComplete: string, problem: string | null) => (
    <Field label={<span className="text-base">{label}</span>} error={problem} required>
      {(p) => <TextInput {...p} autoFocus autoComplete={autoComplete} maxLength={200} className={BIG_INPUT} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
  return (
    <section aria-labelledby="phone-sign-in">
      <h2 id="phone-sign-in" className="font-display text-xl font-semibold">
        {step === "recheck" || step === "recheckEmail" ? t("phoneAuth.recheck.title") : t(mode === "register" ? "phoneAuth.registerTitle" : "phoneAuth.title")}
      </h2>
      {/* the key remounts the fields, so focus moves to the new step's first field */}
      <form ref={form} key={step} onSubmit={submit} noValidate className="mt-3 space-y-4">
        {step === "number" && (
          <>
            <p className="flex items-start gap-2 rounded-lg bg-parchment-deep p-3 text-base">
              <Smartphone className="mt-0.5 size-5 shrink-0 text-umber" aria-hidden />
              {t("join.phone.indiaOnly")}
            </p>
            {mode === "register" && nameField(t("phoneAuth.name"), name, setName, "name", say("name"))}
            <PhoneNumberField label={t("phoneAuth.number")} hint={t("phoneAuth.numberHint")} value={phone} onChange={setPhone} autoFocus={mode === "login"} error={say("phone")} />
          </>
        )}
        {step === "code" && sent && (
          <>
            <p role="status" className="text-base">
              {t("phoneAuth.sentTo", { phone: readable(sent.phone) })}
            </p>
            <CodeField label={t("phoneAuth.code")} hint={t("phoneAuth.codeHint")} value={code} onChange={setCode} autoFocus error={say("code")} />
          </>
        )}
        {step === "name" && (
          <>
            <p className="text-base">{t("phoneAuth.askName")}</p>
            {nameField(t("phoneAuth.name"), name, setName, "name", say("name"))}
          </>
        )}
        {step === "newOwner" && (
          <>
            <p className="text-base">{t("phoneAuth.recheck.newAccount")}</p>
            {nameField(t("phoneAuth.name"), name, setName, "name", say("name"))}
          </>
        )}
        {step === "mfa" && (
          <>
            <p className="text-base">{t("phoneAuth.mfaHint")}</p>
            <CodeField label={t("phoneAuth.mfaCode")} value={mfa} onChange={setMfa} autoFocus error={say("mfa")} />
          </>
        )}
        {step === "recheck" && (
          <>
            <p className="text-base">{t("phoneAuth.recheck.name")}</p>
            {nameField(t("phoneAuth.recheck.accountName"), accountName, setAccountName, "off", say("accountName"))}
          </>
        )}
        {step === "recheckEmail" && (
          <p role="alert" className="rounded-lg border border-haldi-300 bg-haldi-100 p-3 text-base text-ink">
            {t("phoneAuth.recheck.email")}
          </p>
        )}
        {!!error && (
          <div data-form-error tabIndex={-1} className="rounded-lg">
            <ErrorAlert error={phoneError(error)} />
          </div>
        )}
        {step !== "recheckEmail" && (
          <Button type="submit" className={`w-full ${BIG_BUTTON}`} loading={start.isPending || verify.isPending}>
            {t(step === "number" ? "phoneAuth.sendCode" : step === "name" || step === "newOwner" ? "phoneAuth.createAccount" : "phoneAuth.continue")}
          </Button>
        )}
        <div className="flex flex-col items-start">
          {step === "code" && sent && <ResendCode resendAt={sent.resendAt} pending={start.isPending} onResend={sendCode} />}
          {step === "code" && (
            <button type="button" className={BIG_LINK} onClick={toNumber}>
              {t("phoneAuth.changeNumber")}
            </button>
          )}
          {(step === "recheck" || step === "recheckEmail") && (
            <button type="button" className={`${BIG_LINK} text-left`} onClick={() => go("newOwner")}>
              {t("phoneAuth.recheck.notMine")}
            </button>
          )}
          {step === "newOwner" && (
            <button type="button" className={BIG_LINK} onClick={toNumber}>
              {t("phoneAuth.recheck.back")}
            </button>
          )}
          {(step === "name" || step === "mfa") && (
            <button type="button" className={BIG_LINK} onClick={toNumber}>
              {t("phoneAuth.startAgain")}
            </button>
          )}
          {(step === "number" || step === "recheckEmail") && (
            <button type="button" className={BIG_LINK} onClick={() => go("closed")}>
              {t("phoneAuth.useEmail")}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
