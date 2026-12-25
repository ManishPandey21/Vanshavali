import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Smartphone } from "lucide-react";
import { useAuthProviders, useLinkPhone, useMe, useUnlinkPhone, useVerifyLinkPhone } from "../../api/hooks/auth";
import { Button } from "../ui/Button";
import { ErrorAlert } from "../ui/feedback";
import { FreshProof, freshProofReady, type FreshProofValue } from "./FreshProof";
import { BIG_BUTTON, BIG_LINK, CodeField, PhoneNumberField, ResendCode, cleanCode, readable } from "./PhoneFields";
import { codeOf, usePhoneError } from "./phoneErrors";

type View = "summary" | "number" | "code" | "remove";

/** Account page: add, change, confirm again or remove the mobile number used to sign in (ADR-0043). */
export function PhoneSection() {
  const { t } = useTranslation();
  const me = useMe();
  const providers = useAuthProviders();
  const link = useLinkPhone();
  const verify = useVerifyLinkPhone();
  const unlink = useUnlinkPhone();
  const phoneError = usePhoneError();
  const [view, setView] = useState<View>("summary");
  const [phone, setPhone] = useState("");
  const [proof, setProof] = useState<FreshProofValue>({});
  const [mfa, setMfa] = useState("");
  const [code, setCode] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [done, setDone] = useState("");

  const user = me.data;
  if (!user) return null;
  const hint = user.phone_hint ?? null;
  const offered = !!providers.data?.phone;
  if (!offered && !hint) return null;
  const phoneOnly = user.email === null;

  const open = (v: View) => {
    link.reset();
    verify.reset();
    unlink.reset();
    setProof({});
    setMfa("");
    setCode("");
    setPhone("");
    setView(v);
    setDone("");
  };
  const finish = (message: string) => {
    open("summary");
    setDone(message);
  };
  const secondStep = user.mfa_enabled ? { mfa_code: cleanCode(mfa) } : {};
  const proven = freshProofReady(proof) && (!user.mfa_enabled || cleanCode(mfa).length >= 6);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (view === "number" && phone.trim() && proven) {
      link.mutate(
        { phone: phone.trim(), ...proof, ...secondStep },
        {
          onSuccess: (r) => {
            setResendAt(Date.now() + r.resend_after_seconds * 1000);
            setView("code");
          },
        },
      );
    } else if (view === "code" && link.data) {
      verify.mutate({ challenge: link.data.challenge, code: cleanCode(code) }, { onSuccess: () => finish(t("phoneAuth.account.saved")) });
    } else if (view === "remove" && proven) {
      unlink.mutate({ ...proof, ...secondStep }, { onSuccess: () => finish(t("phoneAuth.account.removed")) });
    }
  };
  const proofFields = (
    <>
      <FreshProof value={proof} onChange={setProof} />
      {!phoneOnly && (
        <Link to="/forgot-password" className={BIG_LINK}>
          {t("phoneAuth.account.noPassword")}
        </Link>
      )}
      {user.mfa_enabled && <CodeField label={t("phoneAuth.mfaCode")} value={mfa} onChange={setMfa} />}
    </>
  );
  const error = view === "number" ? link.error : view === "code" ? verify.error : view === "remove" ? unlink.error : null;
  return (
    <section className="card space-y-3 p-5" aria-labelledby="acc-phone">
      <h2 id="acc-phone" className="flex items-center gap-2 font-display text-lg font-semibold">
        <Smartphone className="size-5 text-leaf-700" aria-hidden /> {t("phoneAuth.account.title")}
      </h2>
      {hint ? <p className="text-base font-medium">{t("phoneAuth.account.current", { phone: hint })}</p> : <p className="text-base text-ink-muted">{t("phoneAuth.account.intro")}</p>}
      {phoneOnly && <p className="text-base text-ink-muted">{t("phoneAuth.account.only")}</p>}
      {hint && user.phone_recheck && !phoneOnly && (
        <p className="rounded-lg border border-haldi-300 bg-haldi-100 p-3 text-base text-ink">{t("phoneAuth.account.recheck")}</p>
      )}
      <p role="status" className="text-base font-medium text-leaf-700 empty:hidden">
        {done}
      </p>
      {view === "summary" && (
        <div className="flex flex-wrap gap-2">
          {offered && (
            <Button className={BIG_BUTTON} variant="secondary" onClick={() => open("number")}>
              {t(!hint ? "phoneAuth.account.add" : user.phone_recheck && !phoneOnly ? "phoneAuth.account.confirmAgain" : "phoneAuth.account.change")}
            </Button>
          )}
          {hint && !phoneOnly && (
            <Button className={BIG_BUTTON} variant="ghost" onClick={() => open("remove")}>
              {t("phoneAuth.account.remove")}
            </Button>
          )}
        </div>
      )}
      {view !== "summary" && (
        <form key={view} className="space-y-4" onSubmit={submit} noValidate>
          {view === "number" && (
            <>
              <PhoneNumberField label={t(hint && !user.phone_recheck ? "phoneAuth.account.newNumber" : "phoneAuth.number")} value={phone} onChange={setPhone} autoFocus />
              {proofFields}
            </>
          )}
          {view === "code" && link.data && (
            <>
              <p role="status" className="text-base">
                {t("phoneAuth.sentTo", { phone: readable(phone.trim()) })}
              </p>
              <CodeField label={t("phoneAuth.code")} hint={t("phoneAuth.codeHint")} value={code} onChange={setCode} autoFocus />
              {/* a new code needs fresh proof again, so it starts from the number step */}
              <ResendCode resendAt={resendAt} pending={false} onResend={() => open("number")} />
            </>
          )}
          {view === "remove" && (
            <>
              <p className="text-base">{t("phoneAuth.account.removeHint")}</p>
              {proofFields}
            </>
          )}
          <ErrorAlert error={codeOf(error) ? phoneError(error) : error} />
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              className={BIG_BUTTON}
              variant={view === "remove" ? "danger" : "primary"}
              loading={link.isPending || verify.isPending || unlink.isPending}
              disabled={view === "code" ? cleanCode(code).length < 6 : !proven || (view === "number" && !phone.trim())}
            >
              {t(view === "number" ? "phoneAuth.sendCode" : view === "code" ? "phoneAuth.account.save" : "phoneAuth.account.remove")}
            </Button>
            <Button className={BIG_BUTTON} variant="secondary" onClick={() => open("summary")}>
              {t("phoneAuth.account.cancel")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
