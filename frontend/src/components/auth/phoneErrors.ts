import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client";
import en from "../../i18n/locales/en.json";

/** Turns the server's phone sign-in errors into plain words; anything else is passed through. */
export function usePhoneError() {
  const { t } = useTranslation();
  return (error: unknown): unknown => {
    if (!(error instanceof ApiError) || !(error.code in en.phoneAuth.err)) return error;
    const seconds = (error.details as { retry_after_seconds?: number } | null)?.retry_after_seconds ?? 60;
    return new Error(t(`phoneAuth.err.${error.code}`, { seconds }));
  };
}

/** The error's code, when it is an API error. */
export const codeOf = (error: unknown): string | null => (error instanceof ApiError ? error.code : null);
