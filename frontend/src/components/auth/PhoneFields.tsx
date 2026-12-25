import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, TextInput } from "../ui/form";

/** Larger than the usual controls: these steps are mostly for people who find small text hard. */
export const BIG_INPUT = "text-base! min-h-12!";
export const BIG_BUTTON = "text-base! min-h-12! whitespace-normal!";
export const BIG_LINK = "inline-flex min-h-11 items-center text-base font-medium text-kumkum-800 underline";

/** The number as typed, spaced for reading back: a slip is easier to spot than in a masked one. */
export function readable(phone: string): string {
  const digits = phone.replace(/[\s-]/g, "").replace(/^0/, "");
  return /^\d{10}$/.test(digits) ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : phone;
}

export const cleanCode = (v: string) => v.replace(/\s+/g, "");

export function PhoneNumberField({
  label,
  hint,
  value,
  onChange,
  autoFocus,
  error,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  error?: string | null;
}) {
  return (
    <Field label={<span className="text-base">{label}</span>} hint={hint && <span className="text-sm">{hint}</span>} error={error} required>
      {(p) => (
        <div className="flex items-stretch gap-2">
          <span aria-hidden className="flex items-center rounded-lg border border-stone-300 bg-parchment-deep px-3 text-base">
            +91
          </span>
          <TextInput
            {...p}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={40}
            autoFocus={autoFocus}
            className={`${BIG_INPUT} min-w-0 flex-1 tracking-wide`}
            value={value}
            // the country code is already shown; autofill and habit add it again
            onChange={(e) => onChange(e.target.value.replace(/^\s*(\+|00)91[\s-]*/, ""))}
          />
        </div>
      )}
    </Field>
  );
}

export function CodeField({
  label,
  hint,
  value,
  onChange,
  autoFocus,
  error,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  error?: string | null;
}) {
  return (
    <Field label={<span className="text-base">{label}</span>} hint={hint && <span className="text-sm">{hint}</span>} error={error} required>
      {(p) => (
        <TextInput
          {...p}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={12}
          autoFocus={autoFocus}
          className={`${BIG_INPUT} text-xl! tracking-[0.3em]`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

/** Seconds until `until` (epoch ms), counting down once a second; 0 when it has passed. */
export function useSecondsUntil(until: number): number {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  const waiting = left > 0;
  useEffect(() => {
    setNow(Date.now());
  }, [until]);
  useEffect(() => {
    if (!waiting) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [waiting, until]);
  return left;
}

/** "Send a new code", replaced by a countdown while the server would refuse one. */
export function ResendCode({ resendAt, pending, onResend }: { resendAt: number; pending: boolean; onResend: () => void }) {
  const { t } = useTranslation();
  const left = useSecondsUntil(resendAt);
  if (left > 0) return <p className="flex min-h-11 items-center text-base text-ink-muted">{t("phoneAuth.resendIn", { count: left })}</p>;
  return (
    <button type="button" className={BIG_LINK} disabled={pending} onClick={onResend}>
      {t("phoneAuth.resend")}
    </button>
  );
}
