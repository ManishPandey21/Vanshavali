import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PasswordInput } from "../ui/PasswordInput";
import { useMe, useSendPhoneProof } from "../../api/hooks/auth";
import { Button } from "../ui/Button";
import { ErrorAlert } from "../ui/feedback";
import { Field } from "../ui/form";
import { BIG_BUTTON, CodeField, ResendCode, cleanCode } from "./PhoneFields";
import { usePhoneError } from "./phoneErrors";

/** What the server's `FreshProofIn` takes: a password, or a code sent to the account's own number. */
export interface FreshProofValue {
  password?: string;
  phone_challenge?: string;
  phone_code?: string;
}

export const freshProofReady = (v: FreshProofValue) => !!v.password || (!!v.phone_challenge && cleanCode(v.phone_code ?? "").length >= 6);

/**
 * Asks the person to prove it is them before a sensitive change: their password, or for an account
 * without an email (which has no password they know) a code to their number (ADR-0043).
 */
export function FreshProof({ value, onChange }: { value: FreshProofValue; onChange: (v: FreshProofValue) => void }) {
  const { t } = useTranslation();
  const me = useMe();
  const send = useSendPhoneProof();
  const phoneError = usePhoneError();
  const [resendAt, setResendAt] = useState(0);
  if (me.data?.email !== null) {
    return (
      <Field label={t("account.currentPassword")}>
        {(p) => <PasswordInput {...p} autoComplete="current-password" value={value.password ?? ""} onChange={(e) => onChange({ password: e.target.value })} />}
      </Field>
    );
  }
  const request = () =>
    send.mutate(undefined, {
      onSuccess: (r) => {
        setResendAt(Date.now() + r.resend_after_seconds * 1000);
        onChange({ phone_challenge: r.challenge, phone_code: "" });
      },
    });
  return (
    <div className="space-y-2">
      {value.phone_challenge ? (
        <>
          <CodeField label={t("phoneAuth.proof.code")} hint={t("phoneAuth.codeHint")} value={value.phone_code ?? ""} onChange={(phone_code) => onChange({ ...value, phone_code })} autoFocus />
          <ResendCode resendAt={resendAt} pending={send.isPending} onResend={request} />
        </>
      ) : (
        <>
          <p className="text-base">{t("phoneAuth.proof.intro", { phone: me.data?.phone_hint })}</p>
          <Button variant="secondary" className={BIG_BUTTON} loading={send.isPending} onClick={request}>
            {t("phoneAuth.proof.send")}
          </Button>
        </>
      )}
      <ErrorAlert error={phoneError(send.error)} />
    </div>
  );
}
