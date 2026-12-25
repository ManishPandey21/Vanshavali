import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client";
import { useUnsubscribeDigest } from "../../api/hooks/reminders";
import { ErrorAlert, Spinner } from "../../components/ui/feedback";
import { AuthFrame } from "../auth/AuthPages";

/**
 * Where the "Stop this letter" link in the weekly email lands (ADR-0046 §1). No sign-in: the signed
 * token, carried in the fragment so that it is never sent to a server as part of an address, stops
 * that one letter and nothing else.
 */
export function UnsubscribePage() {
  const { t } = useTranslation();
  const token = useLocation().hash.slice(1);
  const stop = useUnsubscribeDigest();
  const { mutate } = stop;
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !token) return;
    started.current = true;
    mutate(token);
  }, [mutate, token]);
  const invalid = !token || (stop.error instanceof ApiError && stop.error.status < 500 && stop.error.status !== 429 && stop.error.status !== 0);
  return (
    <AuthFrame title={t("digest.stop.title")}>
      <div className="space-y-3 text-base">
        {stop.data ? (
          <>
            <p role="status" className="font-medium">
              {t("digest.stop.done")}
            </p>
            <p className="text-ink-muted">{t("digest.stop.others")}</p>
            <Link className="inline-flex min-h-11 items-center text-kumkum-800 underline" to={`/t/${stop.data.tree_id}/reminders`}>
              {t("digest.stop.again")}
            </Link>
          </>
        ) : invalid ? (
          <>
            <p role="alert" className="font-medium">
              {t("digest.stop.invalid")}
            </p>
            <Link className="inline-flex min-h-11 items-center text-kumkum-800 underline" to="/login">
              {t("digest.stop.signIn")}
            </Link>
          </>
        ) : stop.error ? (
          <ErrorAlert error={stop.error} />
        ) : (
          <Spinner label={t("digest.stop.working")} />
        )}
      </div>
    </AuthFrame>
  );
}
